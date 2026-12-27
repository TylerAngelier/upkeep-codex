import { z } from "zod/v4";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { browseFilters, reference } from "./reader.mjs";
const columns = z
  .array(
    z.enum([
      "priority",
      "status",
      "type",
      "team",
      "project",
      "target",
      "thread",
      "updated",
      "assignee",
    ]),
  )
  .max(9);
const name = z.string().trim().min(1).max(100);
const view = browseFilters
  .omit({ limit: true, offset: true })
  .extend({ name, columns, group: z.enum(["status", "priority", "none"]) });
const state = z.strictObject({
  views: z.array(view).max(200),
  favorites: z.array(reference).max(1000),
  columns: columns.optional(),
});
export const change = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("star"),
    key: reference,
    enabled: z.boolean(),
  }),
  z.strictObject({ action: z.literal("save"), view }),
  z.strictObject({ action: z.literal("remove"), name }),
  z.strictObject({ action: z.literal("columns"), columns }),
]);
export function preferences(dir = join(homedir(), ".config", "upkeep-lab")) {
  const path = join(dir, "views.json");
  function read() {
    try {
      return state.parse(JSON.parse(readFileSync(path, "utf8")));
    } catch (e) {
      if (e.code === "ENOENT") return { views: [], favorites: [] };
      throw e;
    }
  }
  function update(args) {
    const op = change.parse(args);
    const next = read();
    if (op.action === "star") {
      next.favorites = next.favorites.filter((k) => k !== op.key);
      if (op.enabled) next.favorites.unshift(op.key);
    } else if (op.action === "columns") next.columns = op.columns;
    else {
      next.views = next.views.filter(
        (v) => v.name !== (op.view?.name ?? op.name),
      );
      if (op.action === "save") next.views.unshift(op.view);
    }
    const data = state.parse(next);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = path + "." + randomUUID();
    try {
      writeFileSync(tmp, JSON.stringify(data), { flag: "wx", mode: 0o600 });
      renameSync(tmp, path);
    } finally {
      rmSync(tmp, { force: true });
    }
    return data;
  }
  return { read, update };
}
