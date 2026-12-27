import { App } from "@modelcontextprotocol/ext-apps";
const app = new App(
  { name: "upkeep-lab", version: "0.7.0" },
  {},
  { autoResize: false },
);
import { controls } from "./controls.mjs";
const launch = controls(app, el, () => schedule(5000));
const $ = (id) => document.getElementById(id);
const scopes = [...document.querySelectorAll("[data-scope]")];
const compact = matchMedia("(max-width:760px)");
let scope = "all",
  selected = "",
  offset = 0,
  rows = [],
  generation = 0,
  timer,
  initialized = false;
const label = (s) =>
  s.charAt(0).toUpperCase() + s.slice(1).replaceAll("_", " ");
function el(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function status(i) {
  return el("span", "status " + i.status, label(i.status));
}
function detail(i) {
  const target = $("detail");
  target.replaceChildren();
  if (!i) {
    launch(null, null);
    return;
  }
  const top = el("div", "line");
  top.append(el("span", "key", i.key), status(i));
  target.append(top, el("h2", "", i.title));
  const session = el("div", "launch");
  target.append(session);
  launch(session, i);
  for (const [name, value] of [
    ["Priority", label(i.priority)],
    ["Type", label(i.type)],
    ["Assignee", i.assignee || "Unassigned"],
    [
      "Updated",
      new Date(i.updatedAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    ],
  ]) {
    const field = el("div", "line field");
    field.append(el("span", "muted", name), el("span", "", value));
    target.append(field);
  }
  for (const [name, value] of [
    ["Description", i.description || "No description."],
    ["Reason", i.reason],
    ["Unblock", i.unblock],
    ["Resolution", i.summary],
  ]) {
    if (value) target.append(el("h3", "", name), el("p", "", value));
  }
  $("aside").scrollTop = 0;
}
function select(i, open = false) {
  selected = i?.key ?? "";
  for (const row of $("rows").children)
    if (row.dataset.key)
      row.setAttribute("aria-pressed", String(row.dataset.key === selected));
  detail(i);
  if (open && compact.matches && i) {
    $("main").classList.add("reading");
    $("back").focus();
  }
  if (!i) $("main").classList.remove("reading");
}
function back() {
  $("main").classList.remove("reading");
  if (document.querySelector(".launch[data-choosing]:not([data-busy])"))
    detail(rows.find((row) => row.key === selected));
  $("rows").querySelector('[aria-pressed="true"]')?.focus();
}
$("back").onclick = back;
compact.onchange = () => $("main").classList.remove("reading");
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
  $("rows").replaceChildren();
  for (const i of rows) {
    const button = el("button", "row");
    button.dataset.key = i.key;
    button.setAttribute("aria-pressed", String(i.key === selected));
    button.append(
      el("span", "key", i.key),
      el("span", "name", i.title),
      status(i),
    );
    button.onclick = () => select(i, true);
    $("rows").append(button);
  }
  if (!rows.length)
    $("rows").append(
      el(
        "div",
        "empty",
        $("query").value ? "No matching issues" : "No issues in this view",
      ),
    );
  $("rows").scrollTop = 0;
  $("pages").hidden = !offset && page.total <= page.limit;
  $("prev").disabled = offset === 0;
  $("next").disabled = offset + page.limit >= page.total;
  $("range").textContent = rows.length
    ? offset + 1 + "–" + (offset + rows.length) + " of " + page.total
    : "No results";
  const next = rows.find((i) => i.key === selected) ?? rows[0];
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
      .querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }
}
function failure() {
  $("err").textContent =
    "Couldn’t read Upkeep. Check Executor and try Refresh.";
  rows = [];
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
function load(start = 0, wait = 0, background = false) {
  clearTimeout(pollTimer);
  clearTimeout(timer);
  const id = ++generation;
  offset = start;
  if (!background) {
    $("err").textContent = "";
    $("count").textContent = "Loading…";
  }
  $("rows").setAttribute("aria-busy", "true");
  timer = setTimeout(async () => {
    try {
      const r = await app.callServerTool({
        name: "upkeep_browse",
        arguments: { scope, query: $("query").value.trim(), offset: start },
      });
      if (id !== generation) return;
      if (r.isError || !r.structuredContent?.issues) throw Error();
      const page = r.structuredContent;
      if (background && (document.hidden || editing())) return;
      if (start && !page.issues.length) return load(0, 0, background);
      render(page, background);
    } catch {
      if (id !== generation) return;
      if (background)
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
$("query").oninput = () => load(0, 240);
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
  if (e.target.closest(".launch")) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (e.key === "Escape" && $("main").classList.contains("reading"))
    return back();
  if (e.key === "/" && e.target !== $("query")) {
    e.preventDefault();
    $("main").classList.remove("reading");
    $("query").focus();
    return;
  }
  if (!rows.length || $("main").classList.contains("reading")) return;
  const i = rows.findIndex((row) => row.key === selected);
  if (e.key === "Enter" && e.target === $("query")) select(rows[i], true);
  if (["ArrowUp", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    select(
      rows[(i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length],
    );
    const row = $("rows").querySelector('[aria-pressed="true"]');
    row.scrollIntoView({ block: "nearest" });
    if (e.target !== $("query")) row.focus();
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
  .then(() =>
    setTimeout(() => {
      if (!initialized && !generation) load();
    }, 1300),
  )
  .catch(failure);
