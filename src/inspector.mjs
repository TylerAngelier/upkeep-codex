import { el, label, status, person, markdown, webLink } from "./view.mjs";

const relation = {
  parent: "Parent",
  related: "Related",
  blocks: "Blocks",
  blocked_by: "Blocked by",
  duplicate_of: "Duplicate of",
  duplicated_by: "Duplicated by",
  child: "Child",
};
const date = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
function eventView(item) {
  const block = el("div", "event");
  const meta = el("div", "event-meta");
  meta.append(
    person(item.author),
    el("b", "", item.author),
    el("time", "", date(item.at)),
  );
  block.append(meta);
  if (item.body !== undefined) {
    if (item.editedAt) {
      const edited = el("small", "", "Edited");
      edited.title = [item.editor, date(item.editedAt)]
        .filter(Boolean)
        .join(" · ");
      meta.append(edited);
    }
    block.append(markdown(item.body));
  } else if (item.type === "created") {
    block.append(el("p", "", "Created the issue"));
  } else if (item.type === "transitioned") {
    block.append(
      el("p", "", label(item.previous) + " → " + label(item.state.status)),
    );
    for (const value of [
      item.state.reason,
      item.state.unblock,
      item.state.summary,
      item.state.verification?.evidence,
    ])
      if (value) block.append(markdown(value));
  } else {
    const changes = el("details", "diff");
    changes.append(
      el(
        "summary",
        "",
        "Changed " + item.diffs.map((d) => label(d.field)).join(", "),
      ),
    );
    for (const diff of item.diffs) {
      changes.append(
        el("b", "", label(diff.field)),
        el("div", "old", diff.before),
        el("div", "new", diff.after),
      );
    }
    block.append(changes);
  }
  return block;
}
function properties(data) {
  const group = el("details", "extra");
  group.append(el("summary", "", "More properties"));
  const grid = el("div", "fields");
  for (const { label: field, value } of [
    { label: "Team", value: data.team },
    { label: "Project", value: data.project ?? "No project" },
    { label: "Created by", value: data.author },
    { label: "Created", value: date(data.createdAt) },
    { label: "Scheduled", value: data.scheduledAt && date(data.scheduledAt) },
    { label: "Resolved", value: data.resolvedAt && date(data.resolvedAt) },
    ...data.properties,
  ]) {
    if (value == null) continue;
    const row = el("div", "field");
    row.append(
      el("span", "", field),
      webLink(value, value) ?? el("span", "value", value || "—"),
    );
    grid.append(row);
  }
  group.append(grid);
  return group;
}

function reportPanel(app, key) {
  const node = el("div", "reports");
  let loading = false,
    previous;
  const hint = el("p", "notice");
  const results = el("div");
  node.append(hint, results);
  const outcomes = {
    verified: "Repair verified",
    observed: "Investigated",
    failed: "Check failed",
    review: "Needs review",
    uncertain: "Inspect before retrying",
    cancelled: "Stopped",
  };
  async function refresh() {
    if (loading || !node.isConnected || document.hidden) return;
    loading = true;
    if (!previous) hint.textContent = "Loading investigations…";
    try {
      const r = await app.callServerTool({
        name: "upkeep_investigations",
        arguments: { key },
      });
      if (r.isError || !r.structuredContent) throw Error();
      hint.replaceChildren();
      const { items } = r.structuredContent;
      if (JSON.stringify(items) === previous) return;
      results.replaceChildren();
      if (!items.length)
        results.append(
          el("p", "nothing", "No investigations for this ticket."),
        );
      for (const i of items) {
        const item = el("details", "report");
        item.open = !results.childElementCount;
        const summary = el(
          "summary",
          "",
          i.report ? outcomes[i.report.outcome] : label(i.state),
        );
        if (i.held) summary.append(el("strong", "", "On hold"));
        item.append(
          summary,
          el(
            "p",
            "stamp",
            [
              label(i.state),
              date(i.at),
              i.target,
              i.attempts + " attempt" + (i.attempts === 1 ? "" : "s"),
            ]
              .filter(Boolean)
              .join(" · "),
          ),
        );
        if (i.report)
          for (const field of [
            "impact",
            "cause",
            "evidence",
            "action",
            "verification",
            "next",
          ]) {
            item.append(
              el("b", "", field === "next" ? "Next steps" : label(field)),
              el("p", "", i.report[field]),
            );
          }
        if (i.inspection)
          item.append(
            el("b", "", "Inspection"),
            el(
              "p",
              "stamp",
              i.inspection.userId + " · " + date(i.inspection.at),
            ),
            el("p", "", i.inspection.evidence),
          );
        results.append(item);
      }
      if (items.length === 50)
        results.append(
          el("p", "hint", "Showing the latest 50 investigations."),
        );
      previous = JSON.stringify(items);
    } catch {
      const retry = el("button", "load-more", "Retry");
      retry.onclick = refresh;
      hint.replaceChildren(
        previous
          ? "Couldn’t refresh reports. Showing earlier results."
          : "Reports unavailable. Check that Executor supports listInvestigations.",
        retry,
      );
    } finally {
      loading = false;
    }
  }
  return { node, refresh };
}

export function inspector(
  app,
  issue,
  target,
  overview,
  visit,
  tab = "overview",
) {
  let data,
    loading = false,
    snapshot,
    revision = 0;
  const header = el("div", "detail-tabs"),
    notice = el("div", "notice"),
    content = el("div", "details-body");
  const links = el("div", "relationships");
  const extra = el("div", "more");
  const fields = overview.querySelector(".fields");
  fields.after(extra, links);
  target.append(header, notice, content);
  const reports = reportPanel(app, issue.key);
  const tabs = ["overview", "comments", "activity", "investigations"];
  const panels = tabs.map((key) => {
    const button = el("button", "", label(key));
    button.onclick = () => {
      tab = key;
      paint();
      button.focus({ preventScroll: true });
    };
    header.append(button);
    return button;
  });
  function paint() {
    for (const [index, key] of tabs.entries()) {
      const button = panels[index];
      button.setAttribute("aria-pressed", String(tab === key));
      button.replaceChildren(label(key));
      if (data?.[key]?.total != null)
        button.append(el("span", "quantity", data[key].total));
    }
    if (tab === "investigations") {
      if (!content.contains(reports.node)) {
        content.replaceChildren(reports.node);
        reports.refresh();
      }
      return;
    }
    if (tab === "overview") {
      content.replaceChildren(overview);
      return;
    }
    const records = data?.[tab];
    content.replaceChildren();
    if (!records) return;
    if (!records.total)
      content.append(el("p", "nothing", "No " + tab + " yet"));
    for (const item of [...records.items].reverse())
      content.append(eventView(item));
    if (records.offset > 0)
      content.append(more(tab, records.offset, "Show earlier " + tab));
  }
  function more(section, offset, text) {
    const button = el("button", "load-more", text);
    button.onclick = async () => {
      button.disabled = true;
      const id = revision;
      try {
        const next = await fetchPage(section, offset);
        if (!button.isConnected || revision !== id) return;
        const old = data[section];
        if (!next.items.length || next.total !== old.total) {
          button.disabled = false;
          await refresh();
          return;
        }
        if (section === "comments" || section === "activity") {
          old.items.unshift(...next.items);
          old.offset = next.offset;
          paint();
        } else {
          old.items.push(...next.items);
          showLinks();
        }
      } catch {
        button.disabled = false;
        button.textContent = "Retry loading " + section;
      }
    };
    return button;
  }
  function showLinks() {
    links.replaceChildren();
    const count = data.links.total + data.children.total;
    if (!count) return;
    const title = el("h3", "", "Linked issues");
    title.append(el("span", "quantity", count));
    links.append(title);
    for (const section of ["links", "children"]) {
      const page = data[section];
      for (const row of page.items) {
        const { type, issue: other } =
          section === "links" ? row : { type: "child", issue: row };
        const b = el("button", "related");
        b.append(el("span", "kind", relation[type]));
        if (other) {
          b.append(
            status(other.status),
            el("span", "ref", other.key),
            el("span", "related-name", other.title),
          );
          b.title = other.title;
          b.onclick = () => visit(other.key);
        } else {
          b.disabled = true;
          b.append("Issue unavailable");
        }
        links.append(b);
      }
      if (page.items.length < page.total)
        links.append(more(section, page.items.length, "Show more " + section));
    }
  }
  async function fetchPage(section, offset) {
    const r = await app.callServerTool({
      name: "upkeep_ticket_details",
      arguments: { key: issue.key, section, offset },
    });
    if (r.isError || !r.structuredContent) throw Error();
    return r.structuredContent;
  }
  async function refresh() {
    if (
      !target.isConnected ||
      !target.getClientRects().length ||
      document.hidden ||
      loading
    )
      return;
    clearTimeout(timer);
    if (tab === "investigations") reports.refresh();
    loading = true;
    if (!data) notice.textContent = "Loading ticket details…";
    try {
      const latest = await fetchPage("overview", 0);
      if (!target.isConnected || latest.key !== issue.key) return;
      notice.replaceChildren();
      if (data && JSON.stringify(latest) === snapshot) return;
      snapshot = JSON.stringify(latest);
      data = latest;
      revision++;
      const open = extra.querySelector("details")?.open;
      const info = properties(data);
      info.open = !!open;
      extra.replaceChildren(info);
      if (data.assignee)
        fields
          .querySelector(".assignee")
          .replaceChildren(
            person(data.assignee),
            el("span", "", data.assignee),
          );
      showLinks();
      paint();
    } catch {
      if (!target.isConnected) return;
      const retry = el("button", "load-more", "Retry");
      retry.onclick = refresh;
      notice.replaceChildren(
        data
          ? "Couldn’t refresh details. Showing the previous snapshot."
          : "Couldn’t load links and activity.",
        retry,
      );
    } finally {
      loading = false;
    }
  }
  paint();
  const timer = setTimeout(refresh, 160);
  return {
    key: issue.key,
    get tab() {
      return tab;
    },
    refresh,
    dispose() {
      clearTimeout(timer);
      target.replaceChildren();
    },
  };
}
