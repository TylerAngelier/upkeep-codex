const examples = [
  [
    142,
    "Restore drafts after a restart",
    "in_progress",
    "high",
    "Maya Lane",
    "Bug",
  ],
  [
    139,
    "Add keyboard navigation to quick search",
    "in_progress",
    "normal",
    "Alex Wu",
    "Feature",
    true,
  ],
  [
    136,
    "Keep selected filters when switching projects",
    "in_progress",
    "high",
    "Sam Lee",
    "Bug",
  ],
  [
    141,
    "Show a preview of linked documents",
    "open",
    "normal",
    "Alex Wu",
    "Feature",
  ],
  [
    140,
    "Consolidate duplicate activity events",
    "open",
    "low",
    null,
    "Improvement",
  ],
  [
    138,
    "Make the issue list easier to scan",
    "open",
    "high",
    "Maya Lane",
    "Improvement",
    true,
  ],
  [
    135,
    "Cache project icons between sessions",
    "open",
    "low",
    "Eli Kim",
    "Task",
  ],
  [133, "Handle expired invitation links", "open", "critical", null, "Bug"],
  [
    130,
    "Add export options for saved views",
    "open",
    "normal",
    "Noah King",
    "Feature",
  ],
  [
    129,
    "Capture retry reasons in the activity log",
    "blocked",
    "high",
    "Sam Lee",
    "Task",
  ],
  [
    126,
    "Review permissions for guest accounts",
    "waiting",
    "normal",
    "Eli Kim",
    "Task",
  ],
  [
    121,
    "Fix the focus ring in dark mode",
    "resolved",
    "normal",
    "Maya Lane",
    "Bug",
    true,
  ],
  [
    118,
    "Group archived projects by year",
    "resolved",
    "low",
    "Alex Wu",
    "Feature",
  ],
  [
    116,
    "Improve empty states for search",
    "resolved",
    "normal",
    "Noah King",
    "Improvement",
  ],
  [113, "Migrate the notification templates", "cancelled", "low", null, "Task"],
];
const tickets = examples.map(
  ([n, title, status, priority, assignee, type, linked], i) => ({
    key: "APP-" + n,
    title,
    status,
    priority,
    assignee,
    type,
    updatedAt: new Date(Date.now() - (i * 19 + 1) * 3600000).toISOString(),
    link: linked ? { stage: "linked" } : null,
    description:
      i === 0
        ? "Unsent replies disappear when the desktop app restarts. Restore the draft when the user returns to the same conversation.\n\n### Acceptance criteria\n- [x] Save unsent text per conversation\n- [ ] Restore the draft after a restart\n- [ ] Clear the saved draft on send\n\n### Reproduction\n1. Type a reply without sending it.\n2. Quit and reopen the app.\n3. Return to the conversation."
        : title +
          ".\n\nCheck the behavior with an empty workspace and with several active projects.",
  }),
);
const frame = document.querySelector("iframe");
const surface = new URLSearchParams(location.search).has("thread")
  ? "thread"
  : "global";
function preview(text) {
  const dialog = document.querySelector("dialog");
  dialog.querySelector("pre").textContent = text;
  if (!dialog.open) dialog.showModal();
}
const teamId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";
const mainId = "00000000-0000-4000-8000-000000000003";
const actor = (id) => ({ type: "user", id });
for (const [index, t] of tickets.entries())
  Object.assign(t, {
    teamId,
    teamKey: "APP",
    projectId: index % 4 === 1 ? null : projectId,
    assigneeType: "user",
    target: index % 3 === 1 ? "Web" : "Desktop",
    createdAt: t.updatedAt,
    scheduledAt: index % 3 === 0 ? t.updatedAt : null,
    resolvedAt: t.status === "resolved" ? t.updatedAt : null,
    parentId: index === 3 ? mainId : null,
  });
const prefs = JSON.parse(localStorage.getItem("demo-prefs") || "null") ?? {
  favorites: [],
  views: [],
};
function browse({
  scope = "all",
  query = "",
  where = {},
  sort = { field: "updatedAt", direction: "desc" },
} = {}) {
  const issues = tickets.filter((i) => {
    for (const [k, field] of [
      ["priorities", "priority"],
      ["statuses", "status"],
      ["typeKeys", "type"],
      ["teamIds", "teamId"],
    ])
      if (where[k] && !where[k].includes(i[field])) return false;
    if ("projectId" in where && where.projectId !== i.projectId) return false;
    if ("parentId" in where && where.parentId !== i.parentId) return false;
    if ("assignedTo" in where && (where.assignedTo?.id ?? null) !== i.assignee)
      return false;
    if (where.createdBy && where.createdBy.id !== "Alex Wu") return false;
    if (where.fields?.target && where.fields.target !== i.target) return false;
    for (const k of ["createdAt", "updatedAt", "scheduledAt", "resolvedAt"]) {
      const r = where[k];
      if (r && (!i[k] || i[k] < r.from || i[k] > r.to)) return false;
    }
    const closed = ["resolved", "cancelled"].includes(i.status);
    return (
      (scope === "all" || closed === (scope === "closed")) &&
      [i.title, i.key, i.description]
        .join(" ")
        .toLowerCase()
        .replaceAll("-", "")
        .includes(query.toLowerCase().replaceAll("-", ""))
    );
  });
  const value = (t) =>
    sort.field === "number"
      ? Number(t.key.split("-")[1])
      : sort.field === "priority"
        ? ["low", "normal", "high", "critical"].indexOf(t.priority)
        : (t[sort.field] ?? "");
  issues.sort(
    (a, b) =>
      (value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0) *
      (sort.direction === "desc" ? -1 : 1),
  );
  return { issues, total: issues.length, offset: 0, limit: 25 };
}
function run({ name, arguments: args }) {
  const issue = tickets.find((i) => i.key === args.key);
  switch (name) {
    case "upkeep_preferences":
      return prefs;
    case "upkeep_save_preferences": {
      const op = args.change;
      if (op.action === "columns") prefs.columns = op.columns;
      if (op.action === "star") {
        prefs.favorites = prefs.favorites.filter((k) => k !== op.key);
        if (op.enabled) prefs.favorites.unshift(op.key);
      }
      if (op.action === "save" || op.action === "remove") {
        prefs.views = prefs.views.filter(
          (v) => v.name !== (op.name ?? op.view?.name),
        );
        if (op.view) prefs.views.unshift(op.view);
      }
      localStorage.setItem("demo-prefs", JSON.stringify(prefs));
      return prefs;
    }
    case "upkeep_catalogs":
      return {
        listTeams: [{ id: teamId, name: "Applications" }],
        listProjects: [{ id: projectId, name: "Desktop" }],
        listIdentities: [
          ...new Set(tickets.map((t) => t.assignee).filter(Boolean)),
        ].map((id) => ({ actor: actor(id), displayName: id })),
        listTicketTypes: [...new Set(tickets.map((t) => t.type))].map(
          (key) => ({ key, name: key }),
        ),
        listFields: [{ key: "target", name: "Target", kind: { type: "text" } }],
        missing: [],
      };
    case "upkeep_investigations":
      return {
        items:
          issue.key === "APP-142"
            ? [
                {
                  at: issue.updatedAt,
                  state: "completed",
                  attempts: 1,
                  target: "Desktop",
                  held: false,
                  report: {
                    outcome: "review",
                    impact: "Unsent replies disappear on restart.",
                    cause: "Drafts are only stored in memory.",
                    evidence: "A second conversation kept its saved text.",
                    action: "Reproduced with two conversations.",
                    verification: "Confirmed after restarting twice.",
                    next: "Verify restored drafts stay isolated.",
                  },
                  inspection: {
                    at: issue.updatedAt,
                    userId: "Maya Lane",
                    evidence: "Reviewed the restart test.",
                  },
                },
              ]
            : [],
      };
    case "upkeep_browse":
      return browse(args);
    case "upkeep_ticket_details": {
      const events = Array.from({ length: 13 }, (_, idx) => ({
        author: idx % 2 ? "Alex Wu" : "Maya Lane",
        body:
          idx === 12
            ? "Reproduced in the desktop client. See the [test notes](https://example.org/notes)."
            : idx === 11
              ? "I checked the **second conversation**. It still has the original text."
              : "Test run " + (idx + 1) + " recorded.",
        at: new Date(
          Date.parse(issue.updatedAt) - (12 - idx) * 3600000,
        ).toISOString(),
        editedAt: idx === 12 ? issue.updatedAt : null,
      }));
      const comments = issue.key === "APP-142" ? events : [];
      const feed = [
        { type: "created", author: "Alex Wu", at: issue.updatedAt },
        ...comments.map((c) => ({ ...c, type: "commented" })),
        {
          type: "updated",
          at: issue.updatedAt,
          author: "Maya Lane",
          diffs: [{ field: "priority", before: "normal", after: "high" }],
        },
      ];
      const linked =
        issue.key === "APP-142"
          ? [
              { type: "blocked_by", issue: tickets[2] },
              { type: "related", issue: tickets[1] },
            ]
          : [];
      const children = issue.key === "APP-142" ? [tickets[3]] : [];
      const latest = (items) => ({
        items: items.slice(-10),
        offset: Math.max(0, items.length - 10),
        total: items.length,
      });
      if (args.section === "comments" || args.section === "activity") {
        const values = args.section === "activity" ? feed : comments;
        return {
          offset: 0,
          total: values.length,
          items: values.slice(0, args.offset),
        };
      }
      return {
        key: issue.key,
        assignee: issue.assignee,
        team: "Applications",
        project: "Desktop",
        createdAt: issue.updatedAt,
        author: "Alex Wu",
        properties: [
          { label: "Target", value: "Desktop app" },
          { label: "Test notes", value: "https://example.org/notes" },
        ],
        links: latest(linked),
        children: latest(children),
        comments: latest(comments),
        activity: latest(feed),
      };
    }
    case "upkeep_get_issue":
      return { ...issue, discussion: { items: [], nextOffset: null } };
    case "upkeep_get_workflow":
      return { workflow: workflow.replaceAll("{{key}}", args.key) };
    case "upkeep_projects":
      return {
        repositories: [
          { name: "Desktop", path: "~/projects/desktop", id: "demo" },
        ],
      };
    case "upkeep_link_issue":
      issue.link = { stage: "current" };
      return { link: issue.link, outcome: "created" };
    case "upkeep_open":
      preview("In Codex this opens the linked thread for " + args.key + ".");
      return { link: issue.link };
    case "upkeep_draft":
      preview(
        "In Codex this opens an editable project draft for " + args.key + ".",
      );
      return { draft: true };
  }
}
window.addEventListener("message", ({ source, data: d }) => {
  if (source !== frame.contentWindow || d?.jsonrpc !== "2.0") return;
  const send = (x) => source.postMessage({ jsonrpc: "2.0", ...x }, "*");
  const reply = (result) => send({ id: d.id, result });
  switch (d.method) {
    case "ui/initialize":
      reply({
        protocolVersion: d.params.protocolVersion,
        hostInfo: { name: "Demo", version: "1" },
        hostCapabilities: {
          openLinks: {},
          serverTools: {},
          message: { text: {} },
          experimental: { "openai/message": {} },
        },
        hostContext: {
          theme: matchMedia("(prefers-color-scheme:dark)").matches
            ? "dark"
            : "light",
          displayMode: "fullscreen",
        },
      });
      break;
    case "ui/notifications/initialized":
      send({
        method: "ui/notifications/tool-result",
        params: { content: [], structuredContent: browse() },
      });
      break;
    case "tools/call":
      reply({ content: [], structuredContent: run(d.params) });
      break;
    case "ui/open-link":
      preview("External URL · " + d.params.url);
      reply({});
      break;
    case "ui/message":
      preview(d.params.content.map((c) => c.text).join("\n\n"));
      reply({});
      break;
  }
});
frame.srcdoc = html.replace(
  'data-surface="global"',
  'data-surface="' + surface + '"',
);
