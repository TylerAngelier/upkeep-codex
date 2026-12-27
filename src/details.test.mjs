import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDetails } from "./details.mjs";

function fixture() {
  const key = "EX-7",
    actor = { type: "user", id: "u1" },
    time = "2026-12-01T00:00:00Z";
  const row = {
    id: randomUUID(),
    reference: key,
    title: "Check retry state",
    state: { status: "open" },
  };
  const ticket = {
    ...row,
    teamKey: "EX",
    teamId: randomUUID(),
    projectId: randomUUID(),
    parentId: randomUUID(),
    createdBy: actor,
    assignedTo: actor,
    createdAt: time,
    scheduledAt: time,
    resolvedAt: null,
    fields: { attempts: 0, verified: false, owner: ["blue"] },
  };
  const comment = {
    ticketId: ticket.id,
    editedBy: null,
    createdAt: time,
    createdBy: actor,
    body: "Look into this.",
    editedAt: null,
  };
  const event = {
    ticketId: ticket.id,
    type: "updated",
    changes: { fields: { attempts: { before: 0, after: 1 } } },
    previousStatus: "open",
    state: row.state,
    actor,
    at: time,
  };
  const page = (items) => ({ offset: 0, total: items.length, items });
  const context = {
    ticket,
    comments: page([comment]),
    activity: page([{ type: "commented", comment }, event]),
    relations: [
      { type: "blocked_by", ticketId: ticket.id, targetId: randomUUID() },
    ],
    children: page([
      { ...row, parentId: ticket.id, reference: "EX-5", id: randomUUID() },
    ]),
  };
  const calls = [];
  const send = async ({ path, input }) => {
    calls.push({ path, input });
    switch (path) {
      case "tools.upkeep.listTeams":
        return [{ id: ticket.teamId, name: "Examples" }];
      case "tools.upkeep.listProjects":
        return [{ id: ticket.projectId, name: "Desktop" }];
      case "tools.upkeep.listIdentities":
        return [{ actor, displayName: "Example User" }];
      case "tools.upkeep.listFields":
        return [
          {
            name: "Owner",
            key: "owner",
            kind: {
              type: "multi_choice",
              options: [{ key: "blue", label: "Blue team" }],
            },
          },
        ];
      case "tools.upkeep.getTicketContext":
        return context;
      case "tools.upkeep.getTicket":
        return input.id === key
          ? ticket
          : {
              ...row,
              id: input.id,
              reference: input.id === ticket.parentId ? "EX-1" : "EX-2",
            };
      case "tools.upkeep.searchTickets":
        return {
          items: [{ ...row, parentId: input.parentId }],
          total: 11,
          offset: input.offset,
        };
      case "tools.upkeep.listComments":
        return { items: [comment], offset: input.offset, total: 11 };
      case "tools.upkeep.getActivity":
        return { items: [event], offset: input.offset, total: 11 };
      default:
        throw Error("unexpected call");
    }
  };
  return { send, read: createDetails(send), key, calls, context };
}
test("context resolves both ends, actor names and typed fields without exposing the raw record", async () => {
  const { read, key, calls } = fixture();
  const r = await read({ key });
  assert.equal(r.author, "Example User");
  assert.equal(r.project, "Desktop");
  assert.deepEqual(
    r.properties.map((p) => p.value),
    ["0", "false", "Blue team"],
  );
  assert.deepEqual(
    r.links.items.map((i) => [i.type, i.issue.key]),
    [
      ["parent", "EX-1"],
      ["blocked_by", "EX-2"],
    ],
  );
  assert.equal(r.children.items[0].key, "EX-5");
  assert.equal(r.activity.items[0].body, r.comments.items[0].body);
  assert.deepEqual(r.activity.items[1].diffs, [
    { field: "attempts", before: "0", after: "1" },
  ]);
  assert.ok(!JSON.stringify(r).includes("targetId"));
  await read({ key });
  assert.equal(
    calls.filter((c) => c.path.endsWith("listIdentities")).length,
    1,
  );
  assert.equal(
    calls.filter((c) => c.path.endsWith("getTicketContext")).length,
    2,
  );
});
test("page history backwards and fetch children by the verified parent's UUID", async () => {
  const { read, key, calls, context } = fixture();
  for (const section of ["comments", "activity"]) {
    await read({ section, key, offset: 1 });
    assert.deepEqual(calls.at(-1).input, { id: key, limit: 1, offset: 0 });
  }
  await read({ section: "children", key, offset: 10 });
  assert.deepEqual(calls.at(-1).input, {
    parentId: context.ticket.id,
    offset: 10,
    limit: 25,
  });
});
test("unreadable relationships and directories degrade independently", async () => {
  const { send, key } = fixture();
  const r = await createDetails((request) => {
    if (
      request.path.endsWith("getTicket") ||
      request.path.endsWith("listIdentities")
    )
      throw Error("secret");
    return send(request);
  })({ key });
  assert.equal(r.author, "u1");
  assert.equal(r.links.items[0].issue, null);
  assert.equal(r.comments.total, 1);
  assert.ok(!JSON.stringify(r).includes("secret"));
});
test("reject extra arguments, invalid offsets, cross-ticket responses and unknown paths", async () => {
  const { read, key, calls, context } = fixture();
  for (const params of [
    { key, path: "tools.upkeep.addComment" },
    { key, section: "write" },
    { key, offset: -1 },
    { key: "../x" },
  ])
    await assert.rejects(read(params));
  assert.equal(calls.length, 0);
  context.comments.items[0].ticketId = randomUUID();
  await assert.rejects(read({ key }), /mismatch/);
  context.comments.items[0].ticketId = context.ticket.id;
  context.ticket.reference = "EX-8";
  await assert.rejects(read({ key }), /mismatch/);
});

test("resolve only eight links at a time and deduplicate shared targets", async () => {
  const { read, key, context, calls } = fixture();
  const first = context.relations[0];
  context.relations.push({ ...first, type: "related" });
  for (let i = 0; i < 7; i++)
    context.relations.push({ ...first, targetId: randomUUID() });
  const { links } = await read({ key });
  assert.equal(links.total, 10);
  assert.equal(links.items.length, 8);
  assert.equal(
    calls.filter((c) => c.path === "tools.upkeep.getTicket").length,
    7,
  );
  const rest = await read({ key, section: "links", offset: 8 });
  assert.equal(rest.items.length, 2);
  assert.equal(rest.offset, 8);
});
