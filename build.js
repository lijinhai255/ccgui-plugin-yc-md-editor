import { transformSync } from "esbuild";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const read = file => readFileSync(file, "utf8");
const { code } = transformSync(read("main.jsx"), {
  loader: "jsx", jsxFactory: "h", jsxFragment: "Fragment", target: "es2021"
});
mkdirSync("dist", { recursive: true });
const checksums = [];
for (const [name, content] of Object.entries({
  "manifest.json": read("manifest.json"),
  "main.js": read("vendor/editor.js") + code,
  "styles.css": read("vendor/editor.css") + read("styles.css")
})) {
  writeFileSync("dist/" + name, content);
  checksums.push(createHash("sha256").update(content).digest("hex") + "  " + name);
}
writeFileSync("dist/checksums.txt", checksums.join("\n") + "\n");
