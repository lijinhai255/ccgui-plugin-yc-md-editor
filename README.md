# YC Markdown 编辑器

CC GUI 1.3.1 起，需插件 SDK ^0.3.28。社区版 ID 为 yc-md-community，笔记与其他版本相互独立。

启用后从侧栏打开 Markdown 编辑器。新建笔记或将 .md / .markdown 文件复制到左侧显示的实际文档目录。选择笔记位置指定的是存储父目录，宿主在下面使用插件专属目录，不扫描上层，也不会自动迁移旧笔记。

正文有标题时，右上角显示默认收起的「目录」。展开后可按标题层级跳转，点击章节、点击外部或按 Escape 收起。浏览目录不会修改正文。

标注了语言的代码块支持语法高亮，`mermaid` 代码块默认离线预览流程图、状态图、时序图、类图和实体关系图的常用语法。「原始大小」可查看宽图，「查看源码」可编辑，切回「查看图表」重新绘制。预览不改动原文，语法不兼容时以源码为准。

没有修改时保存不写盘。实际编辑后保存可能重排全文；外部修改触发版本冲突时请先备份草稿再重新加载。

选中文字后使用 Cmd/Ctrl+J 改写。仅支持宿主报告可用且支持只读的引擎，生成时选区和指令会发送给所选模型，不要发送敏感信息。应用前不会替换正文。「执行此段」是不同的操作，需活动工作区。

## 权限

- ui:center-tab、ui:sidebar-entry、ui:command、ui:settings-section：编辑页签、侧栏入口、命令及设置。
- ui:file-link-menu：从聊天链接打开笔记目录内的 Markdown 文件。
- plugin.storage：列出、读写笔记和重命名时删除旧文件；storage：保存最近路径和改写模型偏好。
- workspace.metadata.read：读取工作区路径；agent、events：查询模型，启动和中断只读改写，接收输出。
- composer:draft：将选区放入输入框；host:session：用户确认预览后启动普通会话，可能修改工作区。

## 构建

Node.js 24，运行 npm ci 和 npm test。可从本地目录安装 dist。推送与 manifest.version 相同的数字标签由 Actions 测试并发布。

main.jsx 是插件源码。vendor 包含预编译的 yc-sdk-ui 0.4.2 编辑器、文件树和模型选择组件，使用宿主 React。代码高亮使用 lowlight 与 Highlight.js，JS/TS 高亮词表不含浏览器存储 API 名称。图表使用 beautiful-mermaid，按图片显示，不加载外部字体。模型选择组件来自 [Guardian-J](https://github.com/Guardian-J/ccgui-plugin-model-switcher)。插件自有代码为 MIT；第三方代码保留原有许可，见 vendor/editor.js 中的声明。
