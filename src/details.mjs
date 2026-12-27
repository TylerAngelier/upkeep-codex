// App-only projection. Ticket fields and change history stay out of model tools,
// mentions, the list response, launch URLs and draft attachments.
import { z } from "zod/v4";
import { reference } from "./reader.mjs";

export const detailInput = z.strictObject({
  key: reference,
  section: z
    .enum(["overview", "comments", "activity", "children", "links"])
    .default("overview"),
  offset: z.int().nonnegative().default(0),
});
const instant = z.iso.datetime({ offset: true });
const actor = z.object({
  type: z.enum(["user", "agent", "system"]),
  id: z.string(),
});
const status = z.enum([
  "open",
  "in_progress",
  "blocked",
  "waiting",
  "resolved",
  "cancelled",
]);
const state = z.object({
  status,
  summary: z.string().optional(),
  reason: z.string().optional(),
  unblock: z.string().optional(),
  verification: z.object({ evidence: z.string() }).optional(),
});
const scalar = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
]);
const fields = z.record(z.string(), scalar);
const stub = z.object({ id: z.uuid(), reference, title: z.string(), state });
const ticket = stub.extend({
  teamId: z.uuid(),
  teamKey: z.string(),
  projectId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  createdBy: actor,
  assignedTo: actor.nullable(),
  createdAt: instant,
  scheduledAt: instant.nullable(),
  resolvedAt: instant.nullable(),
  fields,
});
const comment = z.object({
  ticketId: z.uuid(),
  editedBy: actor.nullable(),
  createdBy: actor,
  createdAt: instant,
  editedAt: instant.nullable(),
  body: z.string(),
});
const delta = z.object({
  before: z.union([scalar, actor]).nullable(),
  after: z.union([scalar, actor]).nullable(),
});
const changes = z.object({
  title: delta.optional(),
  description: delta.optional(),
  assignedTo: delta.optional(),
  priority: delta.optional(),
  parentId: delta.optional(),
  projectId: delta.optional(),
  scheduledAt: delta.optional(),
  fields: z.record(z.string(), delta).optional(),
});
const event = z.discriminatedUnion("type", [
  z.object({ type: z.literal("commented"), comment }),
  z.object({
    ticketId: z.uuid(),
    type: z.enum(["created", "transitioned", "updated"]),
    actor,
    at: instant,
    previousStatus: status.nullable(),
    state,
    changes: changes.optional(),
  }),
]);
const relation = z.object({
  ticketId: z.uuid(),
  targetId: z.uuid(),
  type: z.enum([
    "related",
    "blocks",
    "blocked_by",
    "duplicate_of",
    "duplicated_by",
  ]),
});
const page = (item) =>
  z.object({
    items: z.array(item),
    total: z.int().nonnegative(),
    offset: z.int().nonnegative(),
  });
const catalog = z.array(z.object({ id: z.uuid(), name: z.string() }));
const people = z.array(z.object({ actor, displayName: z.string() }));
const definitions = z.array(
  z.object({
    key: z.string(),
    name: z.string(),
    kind: z.object({
      options: z
        .array(z.object({ key: z.string(), label: z.string() }))
        .optional(),
    }),
  }),
);
const bundle = z.object({
  ticket,
  comments: page(comment),
  activity: page(event),
  children: page(stub.extend({ parentId: z.uuid() })),
  relations: z.array(relation),
});
const brief = (t) => ({
  key: t.reference,
  title: t.title,
  status: t.state.status,
});
const actorKey = (a) => a.type + ":" + a.id;
const mapPage = (p, fn) => ({ ...p, items: p.items.map(fn) });

export function createDetails(send) {
  const call = async (method, input, schema) =>
    schema.parse(await send({ path: "tools.upkeep." + method, input }));
  // Only display-name catalogs are cached. Keep ticket text request-scoped.
  const cache = new Map();
  function lookup(method, schema) {
    const saved = cache.get(method);
    if (saved && saved.until > Date.now()) return saved.data;
    const data = call(method, {}, schema).catch(() => {
      cache.delete(method);
      return [];
    });
    cache.set(method, { data, until: Date.now() + 300000 });
    return data;
  }
  async function links(context, offset) {
    const { ticket: t, relations } = context;
    const refs = relations.filter((r) => r.ticketId === t.id);
    if (t.parentId) refs.unshift({ type: "parent", targetId: t.parentId });
    const lookups = new Map();
    const items = [];
    // Bound fan-out for large graphs. A missing related ticket never prevents
    // loading comments, history, or the other endpoints.
    for (const { type, targetId } of refs.slice(offset, offset + 8)) {
      if (!lookups.has(targetId))
        lookups.set(
          targetId,
          call("getTicket", { id: targetId }, stub)
            .then((other) => (other.id === targetId ? brief(other) : null))
            .catch(() => null),
        );
      items.push({ type, issue: lookups.get(targetId) });
    }
    return {
      total: refs.length,
      offset,
      items: await Promise.all(
        items.map(async (row) => ({ type: row.type, issue: await row.issue })),
      ),
    };
  }
  return async (args) => {
    const { key, section, offset } = detailInput.parse(args);
    const input = { id: key };
    const names = await lookup("listIdentities", people);
    const actors = new Map(
      names.map((a) => [actorKey(a.actor), a.displayName]),
    );
    const name = (a) => actors.get(actorKey(a)) ?? a.id;
    const showComment = (c) => ({
      author: name(c.createdBy),
      body: c.body,
      at: c.createdAt,
      editedAt: c.editedAt,
      editor: c.editedBy ? name(c.editedBy) : null,
    });
    const format = (value) =>
      value === null
        ? "None"
        : Array.isArray(value)
          ? value.join(", ")
          : typeof value === "object"
            ? name(value)
            : String(value);
    const showEvent = (e) => {
      if (e.type === "commented")
        return { type: e.type, ...showComment(e.comment) };
      const diffs = [];
      function add(field, change) {
        diffs.push({
          field,
          before: format(change.before),
          after: format(change.after),
        });
      }
      for (const [field, change] of Object.entries(e.changes ?? {})) {
        if (field === "fields")
          for (const [key, item] of Object.entries(change)) add(key, item);
        else add(field, change);
      }
      return {
        type: e.type,
        author: name(e.actor),
        at: e.at,
        previous: e.previousStatus,
        state: e.state,
        diffs,
      };
    };
    if (section === "comments" || section === "activity") {
      if (!offset) throw Error("No earlier page");
      const limit = Math.min(offset, 30),
        params = { id: key, limit, offset: offset - limit };
      const result =
        section === "comments"
          ? mapPage(
              await call("listComments", params, page(comment)),
              showComment,
            )
          : mapPage(await call("getActivity", params, page(event)), showEvent);
      if (result.offset !== params.offset) throw Error("Bad page");
      return result;
    }
    if (section === "children") {
      const parent = await call("getTicket", input, stub);
      if (parent.reference !== key) throw Error("Ticket mismatch");
      const result = await call(
        "searchTickets",
        { parentId: parent.id, offset, limit: 25 },
        page(stub.extend({ parentId: z.uuid() })),
      );
      if (
        result.offset !== offset ||
        result.items.some((i) => i.parentId !== parent.id)
      )
        throw Error("Child mismatch");
      return mapPage(result, brief);
    }
    const context = await call("getTicketContext", input, bundle);
    const t = context.ticket;
    if (
      t.reference !== key ||
      context.comments.items.some((c) => c.ticketId !== t.id) ||
      context.activity.items.some(
        (e) => (e.type === "commented" ? e.comment : e).ticketId !== t.id,
      ) ||
      context.children.items.some((c) => c.parentId !== t.id)
    )
      throw Error("Ticket mismatch");
    if (section === "links") return links(context, offset);
    const [related, teams, projects, defs] = await Promise.all([
      links(context, 0),
      lookup("listTeams", catalog),
      t.projectId ? lookup("listProjects", catalog) : [],
      Object.keys(t.fields).length ? lookup("listFields", definitions) : [],
    ]);
    const properties = Object.entries(t.fields).map(([key, value]) => {
      const def = defs.find((d) => d.key === key);
      const choice = (v) =>
        def?.kind.options?.find((o) => o.key === v)?.label ?? String(v);
      return {
        label: def?.name ?? key,
        value: Array.isArray(value)
          ? value.map(choice).join(", ")
          : choice(value),
      };
    });
    return {
      key,
      properties,
      team: teams.find((v) => v.id === t.teamId)?.name ?? t.teamKey,
      project: t.projectId
        ? (projects.find((v) => v.id === t.projectId)?.name ??
          "Unknown project")
        : null,
      author: name(t.createdBy),
      assignee: t.assignedTo ? name(t.assignedTo) : null,
      createdAt: t.createdAt,
      scheduledAt: t.scheduledAt,
      resolvedAt: t.resolvedAt,
      comments: mapPage(context.comments, showComment),
      activity: mapPage(context.activity, showEvent),
      children: mapPage(context.children, brief),
      links: related,
    };
  };
}
