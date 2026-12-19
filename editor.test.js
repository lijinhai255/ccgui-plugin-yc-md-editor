import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React, { act } from "react";
import { JSDOM } from "jsdom";


test("Markdown 页签：授权一次、原文无损、保存重开与外部冲突", async (context) => {
  const manifest = JSON.parse(readFileSync("manifest.json"));
  const files = { "main.js": readFileSync("dist/main.js"), "styles.css": readFileSync("dist/styles.css") };
  assert.equal(manifest.version, "0.4.9");
  assert.equal(manifest.minAppVersion, "1.3.1");
  assert.equal(manifest.sdkVersion, "^0.3.28");
  assert.deepEqual(manifest.permissions.sort(), ["agent", "composer:draft", "events", "host:session", "plugin.storage",
    "storage", "ui:center-tab", "ui:command", "ui:file-link-menu", "ui:settings-section", "ui:sidebar-entry", "workspace.metadata.read"]);
  assert.match(files["styles.css"].toString(), /\.yc-md .tiptap/);
  const { window } = new JSDOM("<main></main>", { pretendToBeVisual: true });
  for (const key of ["window", "document", "HTMLElement", "Node", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "DOMParser", "ShadowRoot", "CustomEvent", "NodeFilter"]) {
    globalThis[key] = window[key];
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.querySelector("main"));
  context.after(() => {
    act(() => root.unmount());
    window.close();
  });
  const { default: activate } = await import("data:text/javascript;base64," + files["main.js"].toString("base64"));
  let tab, opened, folder, location = { kind: "data", path: "/private/notes" };
  let choice = "/empty", empty = true, selections = 0;
  const directory = mkdtempSync(join(tmpdir(), "yc-md-editor-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const plan = join(directory, "PLAN.md");
  const original = "# 初稿\r\n\r\n* 任务\r\n\r\n```tsx\r\nfunction createRouter() { return <AuthPage /> }\r\n```\r\n" +
    "\r\n```mermaid\r\nflowchart LR\r\n  A[安装依赖] --> B[启动服务]\r\n```\r\n";
  writeFileSync(plan, original);
  const readPlan = () => readFileSync(plan, "utf8");
  let expanded = false;
  const texts = [];
  const writes = [], settings = new Map();
  const entries = {}, notes = new Map(), runs = [], interrupts = [], drafts = [], sessions = [];
  let emit, resolveStart;
  let activeWorkspace = "/chat";
  const catalogPaths = [];
  let catalogOffline = false;
  const ctx = {
    react: React,
    ui: {
      registerCenterTab(definition) { tab = definition; }, openCenterTab(key) { opened = key; },
      registerSidebarNav(nav) { entries.nav = nav; }, registerCommand(command) { entries.command = command; },
      registerSettingsSection(settings) { entries.settings = settings; }, registerFileLinkMenuItem(link) { entries.link = link; },
    },
    agent: {
      async generateText(request) { texts.push(request); return "渠道回复"; },
      async catalog(path) {
        catalogPaths.push(path);
        if (catalogOffline) throw new Error("offline");
        return [
          { engine: "claude", available: true, readOnly: false, textOnly: expanded },
          { engine: "hermes", label: "Hermes Agent", available: true, readOnly: false,
            textProviders: expanded ? [{ id: "custom", label: "独立渠道", model: "demo" }] : [] },
          { engine: "pi", available: true, readOnly: true, models: [{ id: "other/flash" }, { id: "provider/flash" }, { id: "provider/pro" }] },
          { engine: "codex", available: true, readOnly: true },
        ];
      },
      async start(request) {
        runs.push(request);
        if (runs.length === 5) return new Promise(resolve => { resolveStart = resolve; });
        if (request.engine === "codex") {
          emit({ runId: "test4", kind: "message", data: { role: "assistant", text: "整条回复" } });
          emit({ runId: "test4", kind: "done" });
        }
        return { runId: "test" + runs.length };
      },
      async interrupt(id) { interrupts.push(id); return true; },
    },
    events: { on(topic, callback) { assert.equal(topic, "agent://yc-md-community"); emit = callback; return () => { emit = null; }; } },
    sessions: { async startRun(request) { sessions.push(request); return { runId: "chat" }; } },
    composer: { setDraft(text) { drafts.push(text); } },
    workspace: { getMetadata: async () => {
      if (!activeWorkspace) throw new Error("no active workspace");
      return { path: activeWorkspace };
    } },
    storage: { get: async key => settings.get(key), set: async (key, value) => settings.set(key, value) },
    documentStorage: {
      getLocation: async () => location,
      async selectLocation(kind) {
        assert.equal(kind, "custom");
        if (!choice) throw new Error("document storage directory selection cancelled");
        return location = { kind, path: choice + "/plugin-data/yc-md-community" };
      },
      async markdownFolder(action) {
        if (action === "current") return folder;
        selections++;
        if (!choice) return null;
        folder = { ...this, path: choice, close: async () => { folder = null; } };
        return folder;
      },
      list: async () => empty ? [] : ["docs/PLAN.md", "secret.txt", ...notes.keys()],
      async remove(path, version) { assert.equal(version, notes.get(path).version); notes.delete(path); },
      async readText(path) {
        if (path.startsWith("notes/")) return notes.get(path);
        assert.equal(path, "docs/PLAN.md");
        const content = readPlan();
        return { content, version: content };
      },
      async writeTextAtomic(path, content, version) {
        if (path.startsWith("notes/")) {
          assert.equal(version, notes.get(path)?.version ?? null);
          notes.set(path, { content, version: "v" + content });
          return { version: "v" + content };
        }
        writes.push([path, content, version]);
        if (version !== readPlan()) throw Object.assign(new Error(), { code: "DOCUMENT_STORAGE_CONFLICT" });
        writeFileSync(plan, content);
        return { version: content };
      },
    },
  };
  const unload = activate(ctx);
  entries.command.run();
  assert.equal(opened, tab.key);
  opened = null;
  entries.nav.onOpen();
  assert.equal(opened, tab.key);
  assert.equal(typeof entries.settings.component, "function");
  const mount = key => act(async () => root.render(React.createElement(tab.component, { key })));
  const click = label => act(async () => [...document.querySelectorAll("button")].find(button => button.textContent === label).click());
  const edit = text => act(async () => { document.querySelector(".tiptap").editor.commands.insertContentAt({ from: 1, to: 3 }, text); });
  const originalFolder = ctx.documentStorage.markdownFolder;
  delete ctx.documentStorage.markdownFolder;
  await mount("community");
  await click("选择笔记位置");
  assert.match(document.body.textContent, /empty\/plugin-data\/yc-md-community/);
  choice = null;
  await click("选择笔记位置");
  assert.match(document.body.textContent, /empty\/plugin-data\/yc-md-community/);
  ctx.documentStorage.markdownFolder = originalFolder;
  choice = "/empty";
  location = { kind: "data", path: "/private/notes" };
  await mount(1);
  assert.match(document.body.textContent, /\/chat/);
  await click("打开文件夹");
  assert.equal(folder.path, "/empty");
  await click("移除目录");
  await mount("detached");
  assert.match(document.body.textContent, /我的笔记/);
  assert.equal(folder, null);
  await click("打开文件夹");
  choice = null;
  await click("打开文件夹");
  assert.equal(folder.path, "/empty");
  choice = "/work";
  empty = false;
  await click("打开文件夹");
  assert.match(document.body.textContent, /已打开文件夹\/work/);
  assert.equal(selections, 4);
  assert.equal(writes.length, 0);
  assert.match(document.body.textContent, /移除目录/);
  assert.doesNotMatch(document.body.textContent, /secret.txt/);
  await click("docs");
  await click("PLAN.md");
  const outline = document.querySelector('button[aria-label="目录"]');
  assert.equal(document.querySelector("pre .hljs-keyword")?.textContent, "function");
  assert.match(document.querySelector(".yc-md-diagram img")?.src ?? "", /^data:image\/svg\+xml,/);
  await click("查看源码");
  assert.equal(document.querySelector(".yc-md-diagram pre").hidden, false);
  await click("查看图表");
  assert.equal(document.querySelector(".yc-md-diagram pre").hidden, true);
  assert.doesNotMatch(files["main.js"].toString(), /\blocalStorage\b/);
  assert.equal(outline?.getAttribute("aria-expanded"), "false");
  const scroll = context.mock.fn();
  document.querySelector(".tiptap h1").scrollIntoView = scroll;
  await act(async () => outline.click());
  await click("初稿");
  assert.equal(scroll.mock.callCount(), 1);
  assert.equal(outline.getAttribute("aria-expanded"), "false");
  await click("保存");
  assert.equal(writes.length, 0);
  assert.equal(readPlan(), original);
  assert.doesNotMatch(document.body.textContent, /重排全文/);
  await edit("终稿");
  await click("打开文件夹");
  assert.match(document.body.textContent, /请先保存/);
  assert.equal(selections, 4);
  assert.match(document.body.textContent, /重排全文/);
  await click("保存");
  assert.match(readPlan(), /^# 终稿/);
  assert.deepEqual(writes, [["docs/PLAN.md", readPlan(), original]]);
  await edit("修订");
  await click("保存");
  assert.equal(writes[1][2], writes[0][1]);
  assert.match(readPlan(), /^# 修订/);
  activeWorkspace = "";
  await mount(2);
  await click("docs");
  await click("PLAN.md");
  assert.equal(document.querySelector(".tiptap h1").textContent, "修订");
  assert.doesNotMatch(document.body.textContent, /请打开工作区后重试/);
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const showModels = () => act(async () => document.querySelector('button[aria-label="改写模型"]').click());
  catalogOffline = true;
  await showModels();
  assert.match(document.body.textContent, /无法加载模型列表/);
  catalogOffline = false;
  await showModels();
  assert.doesNotMatch(document.body.textContent, /无法加载模型列表/);
  assert.equal(catalogPaths.at(-1), folder.path);
  assert.ok(document.querySelector("dialog[open]"));
  await click("关闭");
  await edit("本地");
  assert.doesNotMatch(document.body.textContent, /重排全文/);
  const target = { resolvedPath: folder.path + "/docs/PLAN.md" };
  writeFileSync(plan, "外部");
  await act(async () => entries.link.run(target));
  assert.equal(document.querySelector(".tiptap h1").textContent, "本地");
  await click("保存");
  assert.match(document.body.textContent, /冲突/);
  assert.equal(readPlan(), "外部");
  assert.equal(document.querySelector(".tiptap h1").textContent, "本地");
  await click("重新加载");
  await click("放弃修改");
  assert.equal(document.querySelector(".tiptap").textContent, "外部");
  assert.equal(entries.link.visible({ resolvedPath: "/test.md" }), true);
  assert.equal(entries.link.visible({ resolvedPath: "/test.txt" }), false);
  writeFileSync(plan, "宿主保存");
  await act(async () => entries.link.run(target));
  assert.equal(document.querySelector(".tiptap").textContent, "宿主保存");
  opened = null;
  await act(async () => entries.link.run({ resolvedPath: folder.path + "-other/test.md" }));
  assert.equal(opened, tab.key);
  assert.match(document.body.textContent, /切换目录/);
  await click("移除目录");
  assert.equal(readPlan(), "宿主保存");
  const nameNote = async (action, name) => {
    await click(action);
    const input = document.querySelector('input[aria-label="笔记名称"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, name);
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    await click("确定");
  };
  await nameNote("新建笔记", "草稿");
  await act(async () => { document.querySelector(".tiptap").editor.commands.insertContent("正文段落"); });
  await click("保存");
  await nameNote("重命名", "日记");
  assert.equal(notes.has("notes/草稿.md"), false);
  await mount(3);
  await click("notes/日记.md");
  const editor = document.querySelector(".tiptap").editor;
  assert.equal(editor.getText(), "正文段落");
  editor.view.coordsAtPos = () => ({ left: 0, bottom: 0 });
  const select = () => act(async () => { editor.commands.setTextSelection({ from: 1, to: 3 }); });
  await select();
  await click("润色");
  await click("生成建议");
  assert.equal(runs[0].readOnly, true);
  assert.equal(runs[0].engine, "pi");
  assert.equal(runs[0].workspacePath, location.path);
  await act(async () => emit({ runId: "test1", kind: "error", data: '403 {"message":"Request not allowed","token":"private-value"}' }));
  assert.match(document.body.textContent, /403/);
  assert.doesNotMatch(document.body.textContent, /private-value/);
  await click("关闭");
  await showModels();
  assert.match(document.body.textContent, /供应商渠道/);
  await click("provider");
  const search = document.querySelector('input[aria-label="搜索或选择模型"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(search, "flash");
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  assert.doesNotMatch(document.querySelector("dialog").textContent, /provider\/pro|other\/flash/);
  await act(async () => document.querySelector('button[aria-label="加入自选 provider/flash"]').click());
  assert.deepEqual(settings.get("writer-favorites"), ["pi:provider/flash"]);
  await click("provider/flash");
  assert.deepEqual(settings.get("writer-route"), { engine: "pi", model: "provider/flash" });
  runs.length = 0;
  interrupts.length = 0;
  await act(async () => { editor.commands.setTextSelection(1); });
  await select();
  await click("润色");
  await click("生成建议");
  assert.equal(runs[0].model, "provider/flash");
  assert.equal(runs[0].readOnly, true);
  const finish = runId => act(async () => {
    emit({ runId: "other", kind: "delta", data: "忽略" });
    emit({ runId, kind: "delta", data: "修改" });
    emit({ runId, kind: "done" });
  });
  await finish("test1");
  await click("应用建议");
  assert.equal(editor.getText(), "修改段落");
  await select();
  await click("润色");
  await click("生成建议");
  await click("取消生成");
  assert.deepEqual(interrupts, ["test2"]);
  await click("生成建议");
  await act(async () => { editor.commands.insertContentAt(5, "新增"); });
  await finish("test3");
  await click("应用建议");
  assert.match(document.body.textContent, /文档已变更/);
  await click("关闭");
  await select();
  await act(async () => {
    editor.view.dom.dispatchEvent(new window.KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }));
  });
  assert.ok(document.querySelector('[aria-label="选区操作"]'));
  await act(async () => {
    editor.view.dom.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  assert.equal(document.querySelector('[aria-label="选区操作"]'), null);
  await click("发到输入框");
  assert.deepEqual(drafts, ["修改"]);
  assert.equal(sessions.length, 0);
  await click("执行此段");
  assert.match(document.body.textContent, /执行此段需要活动工作区/);
  assert.equal(sessions.length, 0);
  activeWorkspace = "/work";
  await click("执行此段");
  const preview = document.querySelector("pre").textContent;
  assert.equal(sessions.length, 0);
  await click("确认执行");
  assert.equal(sessions[0].prompt, preview);
  assert.equal(preview, "修改");
  await showModels();
  assert.equal([...document.querySelectorAll("dialog footer button")].find(b => b.textContent === "Claude Code").disabled, true);
  await click("关闭");
  expanded = true;
  await showModels();
  await click("Claude Code");
  await click("引擎默认模型");
  await act(async () => { editor.commands.setTextSelection(1); });
  await select();
  await click("润色");
  await click("生成建议");
  assert.equal(runs.at(-1).engine, "claude");
  assert.equal(runs.at(-1).textOnly, true);
  assert.equal(runs.at(-1).readOnly, true);
  await act(async () => emit({ runId: "test4", kind: "done" }));
  await click("关闭");
  runs.pop();
  await showModels();
  await click("Hermes Agent");
  await click("demo");
  await act(async () => { editor.commands.setTextSelection(1); });
  await select();
  await click("润色");
  await click("生成建议");
  assert.equal(texts[0].providerId, "custom");
  assert.equal(texts[0].model, "demo");
  assert.equal(document.querySelector('[role="log"]').textContent, "渠道回复");
  await click("关闭");
  expanded = false;
  await showModels();
  await click("Codex CLI");
  await click("引擎默认模型");
  await act(async () => { editor.commands.setTextSelection(1); });
  await select();
  await click("润色");
  await click("生成建议");
  assert.equal(runs[3].engine, "codex");
  assert.equal(runs[3].workspacePath, activeWorkspace);
  assert.equal(document.querySelector('[role="log"]').textContent, "整条回复");
  await click("重试");
  await act(async () => {
    unload();
    resolveStart({ runId: "test5" });
  });
  assert.deepEqual(interrupts, ["test2", "test5"]);
  assert.equal(emit, null);
});
