import { z } from "zod/v4";
const configKey = z.string().regex(/^[a-z][a-z0-9_-]*$/);
const actor = z.strictObject({
  type: z.enum(["agent", "user", "system"]),
  id: z.string().min(1),
});
const range = z
  .strictObject({
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
  })
  .refine(
    (r) =>
      (r.from || r.to) &&
      (!r.from || !r.to || Date.parse(r.from) <= Date.parse(r.to)),
  );
const many = (s) => z.array(s).min(1).max(100);
export const constraints = z.strictObject({
  teamIds: many(z.uuid()).optional(),
  projectId: z.uuid().nullable().optional(),
  statuses: many(
    z.enum([
      "open",
      "in_progress",
      "waiting",
      "blocked",
      "resolved",
      "cancelled",
    ]),
  ).optional(),
  priorities: many(z.enum(["critical", "high", "normal", "low"])).optional(),
  typeKeys: many(configKey).optional(),
  assignedTo: actor.nullable().optional(),
  createdBy: actor.optional(),
  parentId: z.uuid().nullable().optional(),
  createdAt: range.optional(),
  updatedAt: range.optional(),
  scheduledAt: range.optional(),
  resolvedAt: range.optional(),
  fields: z
    .record(configKey, z.union([z.string(), z.boolean(), z.number()]))
    .optional(),
});
export const order = z.strictObject({
  field: z.enum([
    "number",
    "priority",
    "title",
    "createdAt",
    "updatedAt",
    "scheduledAt",
    "resolvedAt",
  ]),
  direction: z.enum(["asc", "desc"]),
});
const catalog = z.array(z.object({ id: z.uuid(), name: z.string() }));
const schemas = {
  listTeams: catalog,
  listProjects: catalog,
  listIdentities: z.array(z.object({ actor, displayName: z.string() })),
  listTicketTypes: z.array(z.object({ key: configKey, name: z.string() })),
  listFields: z.array(
    z.object({
      key: configKey,
      name: z.string(),
      kind: z.object({
        type: z.string(),
        options: z
          .array(z.object({ key: configKey, label: z.string() }))
          .optional(),
      }),
    }),
  ),
};
export async function catalogs(send) {
  const missing = [];
  const lists = await Promise.all(
    Object.entries(schemas).map(async ([name, schema]) => {
      try {
        return [
          name,
          schema.parse(await send({ path: "tools.upkeep." + name, input: {} })),
        ];
      } catch {
        missing.push(name);
        return [name, []];
      }
    }),
  );
  return { ...Object.fromEntries(lists), missing };
}
const evidence = z.string().min(1).max(1200);
const history = z
  .array(
    z.object({
      held: z.boolean(),
      target: z.string().nullable(),
      at: z.iso.datetime(),
      attempts: z.int().nonnegative(),
      state: z.enum([
        "pending",
        "running",
        "completed",
        "cancelled",
        "inspection",
      ]),
      inspection: z
        .object({ userId: z.string(), at: z.iso.datetime(), evidence })
        .nullable(),
      report: z
        .object({
          outcome: z.enum([
            "observed",
            "review",
            "verified",
            "failed",
            "uncertain",
            "cancelled",
          ]),
          impact: evidence,
          evidence,
          cause: evidence,
          action: evidence,
          verification: evidence,
          next: evidence,
        })
        .nullable(),
    }),
  )
  .max(50);
export async function investigations(send, id) {
  return {
    items: history.parse(
      await send({ path: "tools.upkeep.listInvestigations", input: { id } }),
    ),
  };
}
