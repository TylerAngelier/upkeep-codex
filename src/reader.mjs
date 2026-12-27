import { constraints, order } from "./queue.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isAbsolute } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod/v4";

export const reference = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]{0,15}$/)
  .refine((key) => Number.isSafeInteger(Number(key.split("-")[1])));
export const filters = z.strictObject({
  query: z.string().trim().max(200).optional(),
  scope: z.enum(["all", "active", "closed"]).default("all"),
  offset: z.int().min(0).default(0),
  limit: z.int().min(1).max(50).default(25),
});
export const browseFilters = filters.extend({
  where: constraints.optional(),
  sort: order.optional(),
});
const active = ["open", "in_progress", "waiting", "blocked"];
const closed = ["resolved", "cancelled"];
const rawTicket = z.object({
  reference,
  title: z.string(),
  description: z.string(),
  typeKey: z.string(),
  priority: z.enum(["low", "normal", "high", "critical"]),
  state: z.object({
    status: z.enum([...active, ...closed]),
    reason: z.string().optional(),
    summary: z.string().optional(),
    verification: z
      .object({ passed: z.literal(true), evidence: z.string() })
      .optional(),
    unblock: z.string().optional(),
  }),
  assignedTo: z.object({ type: z.string(), id: z.string() }).nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
});
const ticket = rawTicket.transform(
  ({
    reference: key,
    title,
    description,
    typeKey,
    priority,
    state,
    assignedTo,
    updatedAt,
  }) => ({
    key,
    title,
    description,
    type: typeKey,
    priority,
    ...state,
    assignee: assignedTo?.id ?? null,
    updatedAt,
    uri: "upkeep://issues/" + key,
  }),
);
// Only app rows carry display metadata, never arbitrary custom fields.
const rowTicket = rawTicket
  .extend({
    teamId: z.uuid().optional(),
    teamKey: z.string().optional(),
    projectId: z.uuid().nullable().optional(),
    fields: z.object({ target: z.unknown().optional() }).optional(),
  })
  .transform((raw) => ({
    ...ticket.parse(raw),
    teamId: raw.teamId,
    teamKey: raw.teamKey,
    projectId: raw.projectId,
    assigneeType: raw.assignedTo?.type,
    target:
      typeof raw.fields?.target === "string" ? raw.fields.target : undefined,
  }));
const comments = z.object({
  items: z.array(
    z
      .object({
        body: z.string(),
        createdAt: z.iso.datetime(),
        createdBy: z.object({ id: z.string() }),
        editedAt: z.iso.datetime().nullable(),
      })
      .transform(({ body, createdAt, createdBy, editedAt }) => ({
        body,
        createdAt,
        author: createdBy.id,
        editedAt,
      })),
  ),
  offset: z.int().nonnegative(),
  total: z.int().nonnegative(),
});
const page = z.object({
  items: z.array(ticket),
  total: z.int().nonnegative(),
  limit: z.int().positive(),
  offset: z.int().nonnegative(),
});
export const unavailable =
  "Unable to read Upkeep. Check the Executor connection and retry.";

export async function executor(call) {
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
    throw Error(unavailable);
  const { stdout } = await promisify(execFile)(helper, [], {
    timeout: 3000,
    maxBuffer: 16384,
  });
  const { Authorization } = z
    .object({ Authorization: z.string().min(1) })
    .parse(JSON.parse(stdout));
  const client = new Client({ name: "upkeep-issues", version: "0.10.0" });
  const timeout = AbortSignal.timeout(10000);
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization } },
    fetch: (url, opts) => {
      if (new URL(url).href !== endpoint.href) throw Error(unavailable);
      return fetch(url, {
        ...opts,
        redirect: "error",
        signal: opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout,
      });
    },
  });
  try {
    await client.connect(transport);
    const r = await client.callTool({
      name: "call",
      arguments: { calls: call },
    });
    if (r.isError) throw Error(unavailable);
    const envelope = r.structuredContent ?? JSON.parse(r.content[0].text);
    const item = envelope.execution?.value;
    if (
      envelope.status !== "completed" ||
      !envelope.execution.ok ||
      !item?.ok ||
      item.path !== call.path
    )
      throw Error(unavailable);
    return item.value;
  } finally {
    await client.close();
  }
}

// Neither the model nor the app can supply a tool path or raw Executor input.
export function createReader(send = executor) {
  async function read(request, schema) {
    try {
      return schema.parse(await send(request));
    } catch {
      throw Error(unavailable);
    }
  }
  return {
    async list(params = {}, viewer = false) {
      const { query, scope, limit, offset, where, sort } = (
        viewer ? browseFilters : filters
      ).parse(params);
      const schema = viewer ? page.extend({ items: z.array(rowTicket) }) : page;
      const search = query?.replace(
        /^([a-z][a-z0-9]{1,9}?)[ -]?([1-9]\d*)$/i,
        (_, team, n) => team.toUpperCase() + "-" + n,
      );
      const input = {
        limit,
        offset,
        ...where,
        sort: sort ?? { field: "updatedAt", direction: "desc" },
      };

      if (scope !== "all") {
        const allowed = scope === "active" ? active : closed;
        input.statuses =
          where?.statuses?.filter((status) => allowed.includes(status)) ??
          allowed;
        if (!input.statuses.length)
          return { issues: [], total: 0, offset, limit };
      }
      // Upkeep's server matches full keys only. For a small queue, include
      // prefix matches while typing, without walking an unbounded backlog.
      if (query && /^[a-z][a-z0-9]{0,9}[- ]?\d*$/i.test(query)) {
        const batch = await read(
          {
            path: "tools.upkeep.searchTickets",
            input: { ...input, limit: 100, offset: 0 },
          },
          schema,
        );
        if (batch.total === batch.items.length) {
          const prefix = search.toUpperCase(),
            term = query.toLowerCase();
          const matches = batch.items.filter(
            (i) =>
              i.key.startsWith(prefix) ||
              i.title.toLowerCase().includes(term) ||
              i.description.toLowerCase().includes(term),
          );
          matches.sort(
            (a, b) => Number(b.key === prefix) - Number(a.key === prefix),
          );
          return {
            issues: matches.slice(offset, offset + limit),
            total: matches.length,
            offset,
            limit,
          };
        }
      }
      if (search) input.search = search;
      const { items: issues, total } = await read(
        { path: "tools.upkeep.searchTickets", input },
        schema,
      );
      return { issues, total, offset, limit };
    },
    async get(raw, { includeComments = false, commentOffset = 0 } = {}) {
      const key = reference.parse(raw);
      const issue = await read(
        { path: "tools.upkeep.getTicket", input: { id: key } },
        ticket,
      );
      if (issue.key !== key) throw Error(unavailable);
      if (!includeComments) return issue;
      const offset = z.int().nonnegative().parse(commentOffset);
      try {
        const page = await read(
          {
            path: "tools.upkeep.listComments",
            input: { id: key, limit: 100, offset },
          },
          comments,
        );
        const next = offset + page.items.length;
        if (page.offset !== offset || (next < page.total && !page.items.length))
          throw Error(unavailable);
        return {
          ...issue,
          discussion: {
            items: page.items,
            nextOffset: next < page.total ? next : null,
          },
        };
      } catch {
        return { ...issue, discussion: { unavailable: true } };
      }
    },
  };
}
