import { test } from "node:test";
import assert from "node:assert/strict";
import { createReader, unavailable } from "./reader.mjs";
const issue = (n) => ({
  reference: "DEMO-" + n,
  title: "A <sample> title",
  description: "Draft content",
  state: { status: "waiting", reason: "external" },
  priority: "normal",
  typeKey: "task",
  updatedAt: "2026-12-03T17:00:00Z",
  assignedTo: null,
  fields: { internal: "not for export" },
  createdBy: { id: "hidden" },
});
const page = {
  total: 3,
  limit: 100,
  offset: 0,
  items: [issue(11), issue(1), issue(3)],
};
test("only reads known Upkeep fields and uses fixed operations", async () => {
  const calls = [];
  const u = createReader(async (req) => {
    calls.push(req);
    return req.input.id ? issue(1) : page;
  });
  const r = await u.list({ scope: "active", query: "Draft content", limit: 3 });
  assert.deepEqual(calls[0], {
    path: "tools.upkeep.searchTickets",
    input: {
      sort: { field: "updatedAt", direction: "desc" },
      statuses: ["open", "in_progress", "waiting", "blocked"],
      search: "Draft content",
      limit: 3,
      offset: 0,
    },
  });
  const one = await u.get("DEMO-1");
  assert.deepEqual(calls[1], {
    path: "tools.upkeep.getTicket",
    input: { id: "DEMO-1" },
  });
  assert.deepEqual(one, r.issues[1]);
  assert.equal(one.status, "waiting");
  assert.ok(!("fields" in one) && !("createdBy" in one));
  assert.equal(one.title, "A <sample> title");
});
test("partial and compact keys, ranking, paging and literal text", async () => {
  const u = createReader(async () => page);
  assert.equal((await u.list({ query: "demo" })).total, 3);
  assert.deepEqual(
    (await u.list({ query: "demo1" })).issues.map((t) => t.key),
    ["DEMO-1", "DEMO-11"],
  );
  assert.equal(
    (await u.list({ query: "Demo-1", offset: 1, limit: 1 })).issues[0].key,
    "DEMO-11",
  );
  assert.equal((await u.list({ query: "draft" })).total, 3);
  assert.equal((await u.list({ query: "none" })).total, 0);
});
test("large queue uses native search and preserves pagination", async () => {
  const calls = [];
  const u = createReader(async (req) => {
    calls.push(req);
    return { ...page, total: 120 };
  });
  await u.list({ query: "demo1", scope: "closed", limit: 10, offset: 10 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].input.search, "DEMO-1");
  assert.deepEqual(calls[1].input.statuses, ["resolved", "cancelled"]);
  assert.equal(calls[1].input.offset, 10);
});
test("rejects caller-provided routes, writes, malformed refs and invalid pages before transport", async () => {
  let calls = 0;
  const u = createReader(() => calls++);
  for (const key of [
    "../file",
    "DEMO-0",
    "XX-1?path=x",
    "DEMO-1/t",
    "DEMO-9999999999999999",
  ])
    await assert.rejects(u.get(key));
  for (const args of [
    { path: "tools.upkeep.createTicket" },
    { url: "https://example.org" },
    { offset: -1 },
    { limit: 1000 },
    { query: "x".repeat(201) },
    { scope: "delete" },
  ])
    await assert.rejects(u.list(args));
  assert.equal(calls, 0);
});
test("upstream errors, malformed data and mismatched identity fail closed", async () => {
  for (const response of [
    () => {
      throw Error("private credential");
    },
    () => ({ items: [{}] }),
    () => issue(3),
  ]) {
    const u = createReader(response);
    await assert.rejects(u.list(), { message: unavailable });
    await assert.rejects(u.get("DEMO-1"), { message: unavailable });
  }
});

test("load visible discussion only on request and retain full Markdown", async () => {
  const calls = [];
  const u = createReader(async (req) => {
    calls.push(req);
    if (req.path === "tools.upkeep.getTicket") return issue(1);
    return {
      items: [
        {
          body: "- [ ] Re-test a restart",
          createdBy: { id: "reviewer" },
          createdAt: "2026-12-04T12:00:00Z",
          editedAt: null,
          id: "private-id",
        },
      ],
      total: 2,
      offset: req.input.offset,
    };
  });
  await u.get("DEMO-1");
  assert.equal(calls.length, 1);
  const options = { includeComments: true };
  const snapshot = await u.get("DEMO-1", options);
  assert.deepEqual(calls[2], {
    path: "tools.upkeep.listComments",
    input: { id: "DEMO-1", limit: 100, offset: 0 },
  });
  assert.equal(snapshot.discussion.nextOffset, 1);
  const { ticketMarkdown } = await import("./drafts.mjs");
  const markdown = ticketMarkdown(snapshot);
  assert.match(
    markdown,
    /## Comments[\s\S]*reviewer[\s\S]*- \[ \] Re-test a restart/,
  );
  assert.match(markdown, /commentOffset=1/);
  assert.doesNotMatch(markdown, /private-id|not for export/);
  const last = await u.get("DEMO-1", { ...options, commentOffset: 1 });
  assert.equal(calls[4].input.offset, 1);
  assert.equal(last.discussion.nextOffset, null);
});

test("a missing discussion is distinguished from an empty one", async () => {
  const { ticketMarkdown } = await import("./drafts.mjs");
  for (const unavailable of [false, true]) {
    const reader = createReader(async ({ path }) => {
      if (path === "tools.upkeep.getTicket") return issue(1);
      if (unavailable) throw Error("sensitive failure");
      return { items: [], total: 0, offset: 0 };
    });
    const markdown = ticketMarkdown(
      await reader.get("DEMO-1", { includeComments: true }),
    );
    assert.match(
      markdown,
      unavailable ? /Could not load comments/ : /No comments/,
    );
    assert.match(markdown, /Draft content/);
    assert.doesNotMatch(markdown, /sensitive failure/);
  }
});
