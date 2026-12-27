import { accessSync, constants, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { isAbsolute, resolve } from "node:path";

// Run once on the user's machine. Save only the address and the helper path.
const endpoint = new URL(process.env.UPKEEP_EXECUTOR_URL);
const helper = process.env.UPKEEP_HEADERS_HELPER;
if (
  endpoint.protocol !== "https:" ||
  endpoint.username ||
  endpoint.password ||
  endpoint.search ||
  endpoint.hash ||
  !isAbsolute(helper)
)
  throw Error(
    "Use an HTTPS Executor MCP endpoint and an absolute header helper path.",
  );
accessSync(helper, constants.X_OK);
writeFileSync(
  "plugins/upkeep-lab/.mcp.json",
  JSON.stringify(
    {
      mcpServers: {
        "upkeep-lab": {
          command: process.execPath,
          args: ["./server.mjs"],
          cwd: ".",
          env: {
            UPKEEP_EXECUTOR_URL: endpoint.href,
            UPKEEP_HEADERS_HELPER: helper,
            UPKEEP_CODEX: execFileSync("/usr/bin/which", ["codex"], {
              encoding: "utf8",
            }).trim(),
            ...(process.argv.includes("--dev-ui")
              ? { UPKEEP_UI_PATH: resolve("plugins/upkeep-lab/issues.html") }
              : {}),
          },
        },
      },
    },
    null,
    2,
  ) + "\n",
  { mode: 0o600 },
);
