import { projectPrompt } from "./drafts.mjs";
import { z } from "zod/v4";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, realpathSync, mkdirSync, rmdirSync } from "node:fs";
import { join, basename } from "node:path";
import { homedir, tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { reference } from "./reader.mjs";
import { withServer } from "./codex.mjs";

class LinkError extends Error {}
export const publicError = (e) =>
  e instanceof LinkError
    ? e.message
    : "Couldn’t reach Codex. Refresh and try again.";
const identity = (key) => ({
  attachmentType: "upkeep_issue",
  identityKey: "upkeep://issues/" + reference.parse(key),
});
export function caller(ctx) {
  const id = ctx?.mcpReq?._meta?.threadId;
  return z.uuid().safeParse(id).success ? id : null;
}
async function owner(call, key) {
  const { data, nextCursor } = await call("thread/attachmentOwner/list", {
    ...identity(key),
    limit: 2,
  });
  if (data.length > 1 || nextCursor)
    throw new LinkError(
      "Multiple threads already reference this issue. No link was changed.",
    );
  if (data.length) z.uuid().parse(data[0].threadId);
  return data[0];
}
function status(row, threadId) {
  if (!row) return null;
  return {
    stage: row.archived
      ? "archived"
      : row.threadId === threadId
        ? "current"
        : "linked",
  };
}
// Codex deduplicates within a thread. Serialize competing claims across local
// plugin processes. There is no persistent Upkeep link index.
async function exclusive(key, fn) {
  const lock = join(
    tmpdir(),
    "upkeep-link-" + process.getuid() + "-" + reference.parse(key),
  );
  for (let n = 0; ; n++) {
    try {
      mkdirSync(lock, { mode: 0o700 });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (n >= 50)
        throw new LinkError(
          "Another link is in progress. Refresh to see the result.",
        );
      await delay(70);
    }
  }
  try {
    return await fn();
  } finally {
    rmdirSync(lock);
  }
}
export function links(reader, serve = withServer) {
  return {
    async browse(params, ctx) {
      const page = await reader.list(params, true);
      if (!page.issues.length) return page;
      const threadId = caller(ctx);
      const blocked = { stage: "unavailable" };
      try {
        return await serve(async (call) => ({
          ...page,
          issues: await Promise.all(
            page.issues.map(async (i) => {
              try {
                return {
                  ...i,
                  link: status(await owner(call, i.key), threadId),
                };
              } catch (e) {
                return { ...i, link: { ...blocked, error: publicError(e) } };
              }
            }),
          ),
        }));
      } catch {
        return {
          ...page,
          issues: page.issues.map((i) => ({ ...i, link: blocked })),
        };
      }
    },
    async link({ key }, ctx) {
      const threadId = caller(ctx);
      if (!threadId)
        throw new LinkError(
          "Open Upkeep Issues inside a saved Codex thread to link it.",
        );
      const issue = await reader.get(key);
      if (issue.key !== key)
        throw new LinkError("The issue could not be verified.");
      return exclusive(key, () =>
        serve(async (call) => {
          const prior = await owner(call, key);
          if (prior)
            return {
              link: status(prior, threadId),
              outcome:
                prior.threadId === threadId ? "existing" : "already-linked",
            };
          // A just-submitted chat may still be flushing its first message to disk.
          for (let n = 0; ; n++) {
            try {
              await call("thread/attachment/add", {
                threadId,
                ...identity(key),
                payload: { key },
              });
              break;
            } catch (e) {
              if (!/thread not found|no rollout/i.test(e.message)) throw e;
              if (n === 3)
                throw new LinkError(
                  "Send a message in this conversation first, then try linking again.",
                );
              await delay(200 * (n + 1));
            }
          }
          const saved = await owner(call, key);
          if (saved?.threadId !== threadId)
            throw new LinkError(
              "Couldn’t verify the link. Refresh before trying again.",
            );
          return { link: status(saved, threadId), outcome: "created" };
        }),
      );
    },
  };
}
export async function reopen({ key }, ctx) {
  const target = await withServer((call) => owner(call, key));
  if (!target)
    throw new LinkError("No linked thread found. Refresh the issue list.");
  if (target.archived)
    throw new LinkError("Restore the archived conversation in Codex first.");
  if (target.threadId !== caller(ctx))
    openUrl("codex://threads/" + target.threadId);
  return { link: status(target, caller(ctx)) };
}
export function openUrl(url) {
  try {
    execFileSync("/usr/bin/open", [url], { timeout: 8000, stdio: "ignore" });
  } catch {
    throw new LinkError(
      "macOS could not open Codex. Check your ChatGPT installation.",
    );
  }
}

// The desktop owns branch selection, checkout creation and submission. The URL
// contains only an approved local root, a validated issue key and fixed text.
export async function projects(call) {
  const roots = new Map();
  let cursor = null;
  do {
    const page = await call("project/list", { cursor, limit: 100 });
    for (const project of page.data) {
      for (const root of project.roots) {
        try {
          const repo = realpathSync(root.path);
          if (!existsSync(join(repo, ".git")) || roots.has(repo)) continue;
          roots.set(repo, {
            id: createHash("sha256").update(repo).digest("hex"),
            repo,
            name: basename(repo),
            path: repo.replace(homedir() + "/", "~/"),
          });
        } catch {
          /* A remote or missing root cannot be opened on this Mac. */
        }
      }
    }
    cursor = page.nextCursor;
  } while (cursor);
  return [...roots.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export async function repositories() {
  return {
    repositories: (await withServer(projects)).map(({ id, name, path }) => ({
      id,
      name,
      path,
    })),
  };
}
export function composeUrl(key, repo) {
  reference.parse(key);
  const url = new URL("codex://new");
  url.searchParams.set("path", repo);
  url.searchParams.set("prompt", projectPrompt(key));
  return url.href;
}
export async function draft(
  { key, repository },
  ctx,
  serve = withServer,
  open = openUrl,
) {
  return serve(async (call) => {
    const prior = await owner(call, key);
    if (prior) return { link: status(prior, caller(ctx)) };
    const root = (await projects(call)).find((r) => r.id === repository);
    if (!root)
      throw new LinkError(
        "The repository is no longer available. Refresh the project list.",
      );
    open(composeUrl(key, root.repo));
    return { draft: true };
  });
}
