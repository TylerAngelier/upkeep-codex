import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { reference } from "./reader.mjs";

// Read only this user's configuration or the packaged template. Never take
// a workflow path from a checkout, a ticket, or a tool argument.
export function loadWorkflow(key, home = homedir()) {
  reference.parse(key);
  let template;
  try {
    template = readFileSync(
      join(home, ".config", "upkeep-lab", "workflow.md"),
      "utf8",
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    template = readFileSync(new URL("./workflow.md", import.meta.url), "utf8");
  }
  if (
    !template.trim() ||
    template.includes("\0") ||
    Buffer.byteLength(template) > 32768
  )
    throw Error("Invalid workflow");
  return template.trim().replaceAll("{{key}}", key);
}
