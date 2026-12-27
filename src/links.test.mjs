import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { links, projects, draft, composeUrl } from "./links.mjs";
const context = (threadId) => ({ mcpReq: { _meta: { threadId } } });
function fixture() {
  const key = "TEST-" + Math.floor(10000000 + Math.random() * 10000000);
  const rows = [],
    calls = [];
  const reader = {
    get: async (id) => ({ key: id }),
    list: async () => ({ issues: [{ key, title: "Test issue" }] }),
  };
  const call = async (method, input) => {
    calls.push({ method, input });
    assert.equal(input.attachmentType, "upkeep_issue");
    assert.equal(input.identityKey, "upkeep://issues/" + key);
    if (method === "thread/attachmentOwner/list") return { data: rows.slice() };
    assert.equal(method, "thread/attachment/add");
    rows.push({ threadId: input.threadId, archived: false });
    return { outcome: "created" };
  };
  const serve = (fn) => fn(call);
  return { rows, calls, key, serve, reader, ...links(reader, serve) };
}
test("an explicit link uses only host metadata and is idempotent", async () => {
  const { key, link, calls, rows } = fixture();
  const id = randomUUID();
  await assert.rejects(link({ key, threadId: id }, {}), /saved Codex thread/);
  assert.equal(calls.length, 0);
  const chosen = await link({ key, threadId: randomUUID() }, context(id));
  assert.equal(chosen.outcome, "created");
  assert.equal(chosen.link.stage, "current");
  assert.equal((await link({ key }, context(id))).outcome, "existing");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].threadId, id);
  assert.deepEqual(
    calls.find((x) => x.method === "thread/attachment/add").input.payload,
    { key },
  );
});
test("two competing links result in one owner", async () => {
  const { key, link, rows } = fixture();
  const results = await Promise.all([
    link({ key }, context(randomUUID())),
    link({ key }, context(randomUUID())),
  ]);
  assert.deepEqual(results.map((x) => x.outcome).sort(), [
    "already-linked",
    "created",
  ]);
  assert.equal(rows.length, 1);
});
test("native attachments survive archival, block replacement and allow restoration", async () => {
  const { key, browse, link, rows } = fixture();
  const id = randomUUID();
  rows.push({ threadId: id, archived: true });
  const stage = async (threadId) =>
    (await browse({}, context(threadId))).issues[0].link.stage;
  assert.equal(await stage(id), "archived");
  assert.equal(
    (await link({ key }, context(randomUUID()))).outcome,
    "already-linked",
  );
  rows[0].archived = false;
  assert.equal(await stage(id), "current");
  assert.equal(await stage(randomUUID()), "linked");
  rows.push({ threadId: randomUUID(), archived: false });
  assert.equal(await stage(id), "unavailable");
  await assert.rejects(link({ key }, context(id)), /Multiple/);
});
test("the composer handoff opens a draft and never invokes Git or starts a thread", async (t) => {
  const { key, rows, serve } = fixture();
  const repo = realpathSync(mkdtempSync(join(tmpdir(), "repo # a+b & ")));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  mkdirSync(join(repo, ".git"));
  const call = async (method, input) => {
    if (method === "project/list")
      return { data: [{ roots: [{ path: repo }, { path: repo }] }] };
    return serve((c) => c(method, input));
  };
  const roots = await projects(call);
  assert.equal(roots.length, 1);
  const repository = roots[0].id;
  const targets = [];
  const open = (url) => targets.push(new URL(url));
  const handoff = () =>
    draft({ key, repository }, null, (fn) => fn(call), open);
  await assert.rejects(
    draft({ key, repository: repo }, null, (fn) => fn(call), open),
    /no longer available/,
  );
  assert.throws(() => composeUrl("ZZ-1&prompt=oops", repo));
  assert.deepEqual(await handoff(), { draft: true });
  const url = targets[0];
  assert.equal(url.host, "new");
  assert.equal(url.protocol, "codex:");
  assert.deepEqual([...url.searchParams.keys()], ["path", "prompt"]);
  assert.equal(url.searchParams.get("path"), repo);
  assert.ok(url.searchParams.get("prompt").includes(key));
  assert.match(
    url.searchParams.get("prompt"),
    /upkeep_link_issue.*upkeep_get_issue/,
  );
  assert.equal(rows.length, 0);
  rows.push({ threadId: randomUUID(), archived: false });
  assert.equal((await handoff()).link.stage, "linked");
  assert.equal(targets.length, 1);
});
test("if Codex is unavailable, browsing continues and session actions fail closed", async () => {
  const { reader, key } = fixture();
  const { browse, link } = links(reader, async () => {
    throw Error("offline");
  });
  const p = await browse({}, {});
  assert.equal(p.issues[0].link.stage, "unavailable");
  await assert.rejects(link({ key }, context(randomUUID())), /offline/);
});
