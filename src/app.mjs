import { toolbar } from "./toolbar.mjs";
import { inspector } from "./inspector.mjs";
import { splitPane } from "./split.mjs";
import { App } from "@modelcontextprotocol/ext-apps";
import { controls } from "./controls.mjs";
import {
  icon,
  el,
  label,
  status,
  priority,
  person,
  markdown,
} from "./view.mjs";
import { groups } from "./grouping.mjs";
const app = new App(
  { name: "upkeep-lab", version: "0.10.0" },
  {},
  { autoResize: false },
);
const launch = controls(app, el, () => schedule(5000));
const $ = (id) => document.getElementById(id);
for (const node of document.querySelectorAll("[data-icon]"))
  node.prepend(icon(node.dataset.icon));
splitPane($("main"), $("divider"));
const scopes = [...document.querySelectorAll("[data-scope]")];
const compact = matchMedia("(max-width:760px)");
const collapsed = new Set();
let scope = "all",
  selected = "",
  offset = 0,
  rows = [],
  visible = [],
  generation = 0,
  timer,
  initialized = false;
let viewer;
const trail = [];
function setView(view) {
  scope = view.scope ?? "all";
  $("query").value = view.query ?? "";
  if (view.group) {
    $("group").value = view.group;
    $("groupLabel").textContent = $("group").selectedOptions[0].textContent;
  }
  for (const b of scopes)
    b.setAttribute("aria-pressed", String(b.dataset.scope === scope));
}
const bar = toolbar(app, {
  visit,
  read: () => ({ query: $("query").value, scope, group: $("group").value }),
  apply: (view) => {
    setView(view);
    $("main").classList.remove("reading");
    load();
  },
  reload: () => load(0, 140),
  redraw: () => {
    if (initialized || rows.length) drawRows();
  },
});
const returnButton = el("button", "return-link");
$("issueKey").before(returnButton);
function updateTrail() {
  returnButton.hidden = !trail.length;
  if (trail.length) returnButton.textContent = "← " + trail.at(-1).key;
}
updateTrail();
function visit(key) {
  load(0, 0, false, { key, scope: "all", query: key });
}
returnButton.onclick = () => {
  const dest = trail.at(-1);
  if (dest) load(dest.offset, 0, false, { ...dest, back: true });
};
$("detail").addEventListener("click", async (event) => {
  const b = event.target.closest("button.external");
  if (!b) return;
  try {
    const r = await app.openLink({ url: b.dataset.url });
    if (r.isError) throw Error();
  } catch {
    b.textContent = b.dataset.url;
    b.title = "Copy this URL to open it manually";
  }
});
function detail(i) {
  const tab = viewer?.key === i?.key ? viewer?.tab : undefined;
  viewer?.dispose();
  viewer = null;
  const target = $("detail");
  target.replaceChildren();
  $("feedback").textContent = "";
  $("issueKey").textContent = i?.key ?? "";
  $("copy").disabled = !i;
  bar.select(i?.key);
  $("close").disabled = false;
  if (!i) {
    launch(null, null);
    target.append(
      el(
        "div",
        "empty",
        rows.length ? "Expand a group to select an issue" : "No issue selected",
      ),
    );
    return;
  }
  const session = el("div", "launch");
  target.append(el("h2", "", i.title), session);
  launch(session, i);
  const overview = el("div", "overview");
  const fields = el("div", "fields");
  for (const [name, symbol, value] of [
    ["Status", status(i.status), label(i.status)],
    ["Priority", priority(i.priority), label(i.priority)],
    ["Assignee", person(i.assignee), i.assignee || "Unassigned"],
    ["Type", icon("type"), label(i.type)],
    [
      "Updated",
      icon("date"),
      new Date(i.updatedAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    ],
  ]) {
    const field = el("div", "field"),
      val = el("div", "value");
    if (name === "Assignee") val.classList.add("assignee");
    val.append(symbol, el("span", "", value));
    field.append(el("span", "", name), val);
    fields.append(field);
  }
  overview.append(fields);
  for (const [name, value] of [
    ["Description", i.description || "No description."],
    ["Reason", i.reason],
    ["Unblock", i.unblock],
    ["Resolution", i.summary],
    ["Verification", i.verification?.evidence],
  ])
    if (value) overview.append(el("h3", "", name), markdown(value));
  const host = el("div", "viewer");
  target.append(host);
  viewer = inspector(app, i, host, overview, visit, tab);
  $("aside").scrollTop = 0;
}
function highlight() {
  for (const row of $("rows").querySelectorAll(".row"))
    row.setAttribute("aria-pressed", String(row.dataset.key === selected));
  const index = visible.findIndex((i) => i.key === selected);
  $("before").disabled = index <= 0;
  $("after").disabled = index >= visible.length - 1 || index < 0;
}
function showPanel(show) {
  $("main").classList.toggle("list-only", !show);
  $("panel").setAttribute("aria-pressed", String(show));
  if (show) viewer?.refresh();
  if (
    !show &&
    document.querySelector(".launch[data-choosing]:not([data-busy])")
  )
    detail(rows.find((i) => i.key === selected));
}
function select(i, open = false) {
  selected = i?.key ?? "";
  highlight();
  detail(i);
  if (open && i) {
    showPanel(true);
    if (compact.matches) {
      $("main").classList.add("reading");
      $("back").focus();
    }
  }
  if (!i) $("main").classList.remove("reading");
}
function back() {
  $("main").classList.remove("reading");
  if (document.querySelector(".launch[data-choosing]:not([data-busy])"))
    detail(rows.find((i) => i.key === selected));
  $("rows").querySelector('.row[aria-pressed="true"]')?.focus();
}
$("back").onclick = back;
$("panel").onclick = () => showPanel($("main").classList.contains("list-only"));
$("close").onclick = () => {
  showPanel(false);
  $("panel").focus();
};
compact.onchange = () => {
  $("main").classList.remove("reading");
  showPanel(true);
};
let feedbackTimer;
$("copy").onclick = async () => {
  const key = selected;
  try {
    await navigator.clipboard.writeText(key);
    if (selected === key) $("feedback").textContent = "Copied";
  } catch {
    if (selected === key) {
      const range = document.createRange();
      range.selectNodeContents($("issueKey"));
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      $("feedback").textContent = "Select & copy";
    }
  }
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => ($("feedback").textContent = ""), 1600);
};
function move(by, focus = false) {
  const index = visible.findIndex((i) => i.key === selected);
  const next = visible[index + by];
  if (!next) return;
  select(next);
  const row = $("rows").querySelector('.row[aria-pressed="true"]');
  row?.scrollIntoView({ block: "nearest" });
  if (focus) row?.focus({ preventScroll: true });
}
$("before").onclick = () => move(-1);
$("after").onclick = () => move(1);
function drawRows() {
  const field = $("group").value;
  const container = $("rows");
  const content = document.createDocumentFragment();
  container.style.setProperty(
    "--key-width",
    Math.min(120, Math.max(54, ...rows.map((i) => i.key.length * 7.2))) + "px",
  );
  visible = [];
  for (const [name, items] of groups(rows, field)) {
    if (name) {
      const header = el("button", "heading");
      header.dataset.group = name;
      header.setAttribute("aria-expanded", String(!collapsed.has(name)));
      const chevron = icon("down", 13);
      chevron.classList.add("fold");
      header.append(
        field === "status" ? status(name) : priority(name),
        el("span", "", label(name)),
        el("span", "quantity", items.length),
        chevron,
      );
      header.onclick = () => {
        if (collapsed.has(name)) collapsed.delete(name);
        else collapsed.add(name);
        const y = container.scrollTop;
        drawRows();
        const replacement = [...container.querySelectorAll(".heading")].find(
          (n) => n.dataset.group === name,
        );
        container.scrollTop = y;
        replacement?.focus({ preventScroll: true });
        if (!visible.some((i) => i.key === selected)) select(visible[0]);
      };
      content.append(header);
    }
    if (collapsed.has(name)) continue;
    for (const i of items) {
      const row = bar.row(i);
      row.onclick = () => select(i, true);
      content.append(row);
      visible.push(i);
    }
  }
  if (!rows.length) {
    const empty = el("div", "empty");
    empty.append(
      icon("search", 22),
      el(
        "strong",
        "",
        $("query").value ? "No matching issues" : "No issues in this view",
      ),
    );
    if ($("query").value) {
      const clear = el("button", "", "Clear search");
      clear.onclick = () => {
        $("query").value = "";
        $("query").focus();
        load();
      };
      empty.append(clear);
    }
    content.append(empty);
  }
  container.replaceChildren(content);
  highlight();
}
$("group").onchange = () => {
  collapsed.clear();
  $("groupLabel").textContent = $("group").selectedOptions[0].textContent;
  drawRows();
  if (!selected) select(visible[0]);
  $("rows")
    .querySelector('.row[aria-pressed="true"]')
    ?.scrollIntoView({ block: "nearest" });
};
function render(page, background = false) {
  const prev = rows.find((row) => row.key === selected);
  const scroll = $("rows").scrollTop;
  const detailScroll = $("aside").scrollTop;
  const focused = document.activeElement?.dataset.key;
  if (
    background &&
    rows.length &&
    JSON.stringify(rows) === JSON.stringify(page.issues) &&
    $("count").textContent === String(page.total)
  ) {
    $("err").textContent = "";
    return;
  }
  $("err").textContent = "";
  // Preserve handler identity when another issue is updated in the background.
  rows = page.issues.map((item) =>
    background &&
    prev?.key === item.key &&
    JSON.stringify(item) === JSON.stringify(prev)
      ? prev
      : item,
  );

  offset = page.offset;
  $("count").textContent = page.total;
  if (!background) collapsed.clear();
  drawRows();
  $("rows").scrollTop = 0;
  $("pages").hidden = !offset && page.total <= page.limit;
  $("prev").disabled = offset === 0;
  $("next").disabled = offset + page.limit >= page.total;
  $("range").textContent = rows.length
    ? offset + 1 + "–" + (offset + rows.length) + " of " + page.total
    : "No results";
  const next = visible.find((i) => i.key === selected) ?? visible[0];
  if (!background || !prev || next !== prev) select(next);
  if (background) {
    $("rows").scrollTop = scroll;
    if (prev && next?.key === prev.key) $("aside").scrollTop = detailScroll;
    if (focused)
      [...$("rows").children]
        .find((row) => row.dataset.key === focused)
        ?.focus({ preventScroll: true });
  } else {
    $("rows")
      .querySelector('.row[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }
}
function failure() {
  $("err").textContent =
    "Couldn’t read Upkeep. Check Executor and try Refresh.";
  rows = [];
  visible = [];
  select();
  $("rows").replaceChildren();
  $("count").textContent = "";
  $("pages").hidden = true;
}
let pollTimer;
let lastCheck = 0;
const editing = () =>
  !!document.querySelector(".launch[data-choosing], .launch[data-busy]");
function schedule(delay = 30000) {
  clearTimeout(pollTimer);
  if (!document.hidden) pollTimer = setTimeout(refreshVisible, delay);
}
function refreshVisible() {
  if (document.hidden || $("rows").hasAttribute("aria-busy")) return;
  if (editing()) return schedule(5000);
  load(offset, 0, true);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearTimeout(pollTimer);
  else if (initialized || generation) refreshVisible();
});
window.addEventListener("focus", () => {
  if (lastCheck && Date.now() - lastCheck >= 5000) refreshVisible();
});
function load(start = 0, wait = 0, background = false, destination) {
  if (
    !background &&
    !destination &&
    trail.length &&
    (start !== offset || $("query").value !== selected || scope !== "all")
  ) {
    trail.length = 0;
    updateTrail();
  }
  clearTimeout(pollTimer);
  clearTimeout(timer);
  const id = ++generation;
  const query = destination?.query ?? $("query").value.trim();
  const filter = destination?.scope ?? scope;
  if (!background && !destination) {
    $("err").textContent = "";
    $("count").textContent = "Loading…";
  }
  $("rows").setAttribute("aria-busy", "true");
  timer = setTimeout(async () => {
    try {
      const r = await app.callServerTool({
        name: "upkeep_browse",
        arguments: {
          scope: filter,
          query,
          offset: start,
          ...(destination
            ? { where: destination.where, sort: destination.sort }
            : bar.query()),
        },
      });
      if (id !== generation) return;
      if (r.isError || !r.structuredContent?.issues) throw Error();
      const page = r.structuredContent;
      if (background && (document.hidden || editing())) return;
      if (!destination && start && !page.issues.length)
        return load(0, 0, background);
      if (destination) {
        if (!page.issues.some((item) => item.key === destination.key))
          throw Error();
        if (destination.back) trail.pop();
        else if (selected)
          trail.push({
            key: selected,
            ...structuredClone(bar.current()),
            offset,
          });
        updateTrail();
        bar.restore(destination);
        setView(destination);
        selected = destination.key;
      }
      const existing = viewer;
      render(page, background);
      if (destination) {
        showPanel(true);
        if (compact.matches) $("main").classList.add("reading");
      }
      if (background && viewer === existing) viewer?.refresh();
    } catch {
      if (id !== generation) return;
      if (destination)
        $("err").textContent =
          "Couldn’t open " + destination.key + ". Try searching for it.";
      else if (background)
        $("err").textContent =
          "Refresh failed. Showing previous results and retrying automatically.";
      else failure();
    } finally {
      if (id === generation) {
        $("rows").removeAttribute("aria-busy");
        lastCheck = Date.now();
        schedule(editing() ? 5000 : 30000);
      }
    }
  }, wait);
}
$("refresh").onclick = () => load(offset);
$("query").oninput = () => {
  if ($("main").classList.contains("reading"))
    $("main").classList.remove("reading");
  load(0, 240);
};
for (const button of scopes)
  button.onclick = () => {
    scope = button.dataset.scope;
    for (const s of scopes)
      s.setAttribute("aria-pressed", String(button === s));
    load();
  };
$("next").onclick = () => load(offset + 25);
$("prev").onclick = () => load(Math.max(0, offset - 25));
document.onkeydown = (e) => {
  if (
    e.target.closest(".launch,select,#menu") ||
    $("menu").matches(":popover-open") ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.isComposing
  )
    return;
  const reading = $("main").classList.contains("reading");
  if (e.key === "Escape") {
    if (e.target === $("query") && !$("query").value) $("query").blur();
    else if (reading) back();
    return;
  }
  if (e.key === "/" && e.target !== $("query")) {
    e.preventDefault();
    if (reading) back();
    $("query").focus();
    return;
  }
  if (!visible.length || reading) return;
  if (e.key === "Enter" && e.target === $("query"))
    select(
      visible.find((i) => i.key === selected),
      true,
    );
  if (["ArrowUp", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    move(e.key === "ArrowDown" ? 1 : -1, e.target !== $("query"));
  }
};
app.ontoolresult = (r) => {
  if (generation || initialized) return;
  initialized = true;
  if (r.structuredContent?.issues) render(r.structuredContent);
  else failure();
  lastCheck = Date.now();
  schedule();
};
app
  .connect()
  .then(() => {
    bar.start();
    setTimeout(() => {
      if (!initialized && !generation) load();
    }, 1300);
  })
  .catch(failure);
