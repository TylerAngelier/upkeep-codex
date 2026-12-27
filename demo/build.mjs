// Render the real MCP client in a mock host, with no account or network.
import { readFileSync, writeFileSync } from "node:fs";
const read = (file) => readFileSync(file, "utf8");
const data = JSON.stringify([
  read("plugins/upkeep-lab/issues.html"),
  read("src/workflow.md"),
]).replaceAll("<", "\\u003c");
writeFileSync(
  "demo/index.html",
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Upkeep Issues · Sample workspace</title>
<style>
:root{color-scheme:light dark}body{margin:0}iframe{display:block;width:100vw;height:100dvh;border:0}
dialog{width:min(460px,80vw);border:1px solid #85859a66;border-radius:14px;padding:22px;font:14px/1.5 system-ui}
dialog::backdrop{background:#11131a66}pre{white-space:pre-wrap;max-height:50vh;overflow:auto;font:inherit}
button{padding:6px 12px}
</style></head><body>
<iframe title="Upkeep Issues"></iframe><dialog><strong>Sample workspace</strong><pre></pre><form method="dialog"><button>Close</button></form></dialog>
<script>const [html,workflow]=${data};\n${read("demo/host.js")}</script></body></html>`,
);
