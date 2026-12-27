import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReader } from "./reader.mjs";
import { catalogs, investigations } from "./queue.mjs";
import { preferences } from "./preferences.mjs";

test("advanced view constraints and ordering reach both searches before pagination", async () => {
  const calls = [];
  const reader = createReader(async (request) => {
    calls.push(request);
    return { items: [], limit: 10, offset: 0, total: 150 };
  });
  const where = {
    assignedTo: null,
    priorities: ["high", "critical"],
    teamIds: [randomUUID()],
    projectId: null,
    typeKeys: ["task"],
    statuses: ["open", "resolved"],
    fields: { verified: false, retries: 0 },
    updatedAt: { from: "2026-10-10T00:00:00.000Z" },
  };
  const sort = { field: "priority", direction: "asc" };
  await reader.list(
    { query: "APP-1", scope: "active", offset: 25, where, sort },
    true,
  );
  assert.equal(calls.length, 2);
  for (const { path, input } of calls) {
    assert.equal(path, "tools.upkeep.searchTickets");
    assert.deepEqual(input, {
      ...where,
      statuses: ["open"],
      sort,
      ...(input.limit === 100
        ? { limit: 100, offset: 0 }
        : { limit: 25, offset: 25, search: "APP-1" }),
    });
  }
  const empty = await reader.list(
    { scope: "closed", where: { statuses: ["open"] } },
    true,
  );
  assert.equal(empty.total, 0);
  assert.equal(calls.length, 2);
  for (const params of [
    { where: { path: "evil" } },
    { sort: { field: "bad", direction: "asc" } },
    {
      where: {
        updatedAt: { from: "2026-12-01T00:00:00Z", to: "2026-01-01T00:00:00Z" },
      },
    },
  ])
    await assert.rejects(reader.list(params, true));
  assert.equal(calls.length, 2);
});
test("viewer-only fields exclude all other custom values from tickets and mentions", async () => {
  const t = {
    reference: "APP-1",
    title: "One",
    description: "",
    state: { status: "open" },
    priority: "normal",
    typeKey: "test",
    fields: { target: "Desktop", hidden: "private" },
    assignedTo: null,
    updatedAt: new Date().toISOString(),
  };
  const r = createReader(async () => ({
    items: [t],
    offset: 0,
    total: 1,
    limit: 25,
  }));
  const data = await r.list({}, true);
  assert.equal(data.issues[0].target, "Desktop");
  assert.ok(!JSON.stringify(data).includes("private"));
  assert.ok(!JSON.stringify(await r.list()).includes("Desktop"));
});
test("catalog fallback identifies individual missing sources", async () => {
  const c = await catalogs(async ({ path }) => {
    if (path.endsWith("listFields")) throw Error("private");
    return [];
  });
  assert.deepEqual(c.missing, ["listFields"]);
  assert.deepEqual(c.listFields, []);
});
test("local views, stars and columns persist across clients with private permissions", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "upkeep-views-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "views.json"),
    a = preferences(dir),
    b = preferences(dir);
  const view = {
    name: "Open work",
    group: "none",
    where: { projectId: null, assignedTo: null },
    query: "desktop",
    scope: "active",
    sort: { field: "number", direction: "asc" },
    columns: ["type", "status"],
  };
  a.update({ action: "save", view });
  b.update({ action: "star", key: "APP-1", enabled: true });
  a.update({ action: "columns", columns: [] });
  assert.deepEqual(b.read(), {
    views: [view],
    favorites: ["APP-1"],
    columns: [],
  });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  b.update({ action: "save", view: { ...view, query: "next" } });
  assert.deepEqual(a.read().views, [{ ...view, query: "next" }]);
  assert.throws(() =>
    a.update({ action: "save", view: { ...view, offset: 20 } }),
  );
  assert.throws(() => a.update({ action: "star", key: "../", enabled: true }));
  a.update({ action: "remove", name: view.name });
  a.update({ action: "star", key: "APP-1", enabled: false });
  assert.deepEqual(b.read(), { views: [], favorites: [], columns: [] });
  writeFileSync(file, "unreadable");
  assert.throws(() => a.update({ action: "columns", columns: [] }));
  assert.equal(readFileSync(file, "utf8"), "unreadable");
});
test("investigations use one fixed read, redact internal identifiers and distinguish empty from failed", async () => {
  const report = {
    outcome: "review",
    impact: "impact",
    cause: "cause",
    evidence: "<img>",
    action: "none",
    verification: "pending",
    next: "check",
  };
  const attempt = {
    at: new Date().toISOString(),
    held: true,
    state: "inspection",
    target: "Desktop",
    attempts: 2,
    report,
    inspection: null,
  };
  const result = await investigations(async (req) => {
    assert.deepEqual(req, {
      path: "tools.upkeep.listInvestigations",
      input: { id: "APP-42" },
    });
    return [{ ...attempt, threadId: "hidden", turnId: "internal" }];
  }, "APP-42");
  assert.deepEqual(result.items, [attempt]);
  assert.deepEqual(await investigations(async () => [], "APP-42"), {
    items: [],
  });
  await assert.rejects(
    investigations(async () => [{ ...attempt, state: "unknown" }], "APP-42"),
  );
  await assert.rejects(
    investigations(async () => {
      throw Error();
    }, "APP-42"),
  );
});
