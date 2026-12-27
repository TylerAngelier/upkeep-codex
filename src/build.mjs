import { build } from "esbuild";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
const to = "plugins/upkeep-lab/";
copyFileSync("src/workflow.md", to + "workflow.md");
const notices = ["lucide", "marked"]
  .map(
    (name) =>
      name + "\n\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
  )
  .join("\n\n");
writeFileSync(to + "THIRD_PARTY_NOTICES.txt", notices);
await build({
  entryPoints: ["src/server.mjs"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: to + "server.mjs",
  banner: {
    js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);",
  },
});
const out = await build({
  entryPoints: ["src/app.mjs"],
  platform: "browser",
  bundle: true,
  write: false,
  minify: true,
});
writeFileSync(
  to + "issues.html",
  readFileSync("src/app.html", "utf8")
    .replace("/* styles */", () => readFileSync("src/app.css", "utf8"))
    .replace(
      "<!--bundle-->",
      () =>
        "<script>" +
        out.outputFiles[0].text.replaceAll("</script", "<\\/script") +
        "</script>",
    ),
);
