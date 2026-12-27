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
function browse({ scope = "all", query = "" } = {}) {
  const issues = tickets.filter((i) => {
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
  return { issues, total: issues.length, offset: 0, limit: 25 };
}
function run({ name, arguments: args }) {
  const issue = tickets.find((i) => i.key === args.key);
  switch (name) {
    case "upkeep_browse":
      return browse(args);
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
