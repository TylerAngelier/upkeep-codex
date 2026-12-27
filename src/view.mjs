import {
  createElement,
  Star,
  Bookmark,
  SlidersHorizontal,
  ListFilter,
  Trash2,
  ArrowLeft,
  Ban,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleCheck,
  CirclePause,
  CircleX,
  Copy,
  Layers,
  Link2,
  List,
  ListTodo,
  MessageSquare,
  PanelRight,
  RefreshCw,
  Search,
  Square,
  SquareCheck,
  SquareTerminal,
  Tag,
  UserRound,
  X,
  CircleAlert,
} from "lucide";
import { marked } from "marked";

const symbols = {
  star: Star,
  bookmark: Bookmark,
  display: SlidersHorizontal,
  filter: ListFilter,
  trash: Trash2,
  right: ChevronRight,
  up: ChevronUp,
  down: ChevronDown,
  search: Search,
  refresh: RefreshCw,
  panel: PanelRight,
  close: X,
  back: ArrowLeft,
  copy: Copy,
  list: List,
  active: ListTodo,
  closed: CircleCheck,
  group: Layers,
  link: Link2,
  chat: MessageSquare,
  start: SquareTerminal,
  person: UserRound,
  open: Circle,
  resolved: CircleCheck,
  waiting: CirclePause,
  blocked: Ban,
  cancelled: CircleX,
  critical: CircleAlert,
  type: Tag,
  date: CalendarDays,
  yes: SquareCheck,
  no: Square,
};
export function icon(name, size = 15) {
  return createElement(symbols[name], {
    width: size,
    height: size,
    "aria-hidden": "true",
    "stroke-width": 1.8,
  });
}
export function el(tag, cls = "", text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
export const label = (s) =>
  s.charAt(0).toUpperCase() + s.slice(1).replaceAll("_", " ");
function titled(node, title) {
  node.title = title;
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", title);
  return node;
}
export function status(s) {
  const node = titled(el("span", "symbol " + s), label(s));
  if (s !== "in_progress")
    node.append(icon(Object.hasOwn(symbols, s) ? s : "open"));
  return node;
}
export function priority(p) {
  const node = titled(el("span", "bars " + p), label(p) + " priority");
  if (p === "critical") node.append(icon("critical"));
  else node.append(el("i"), el("i"), el("i"));
  return node;
}
export function person(name) {
  const node = titled(el("span", "person"), name || "Unassigned");
  if (!name) {
    node.classList.add("unassigned");
    node.append(icon("person", 12));
    return node;
  }
  const hue = Array.from(name).reduce(
    (acc, c) => (acc * 31 + c.codePointAt(0)) % 360,
    0,
  );
  node.style.setProperty("--hue", String(hue));
  node.textContent = name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => Array.from(n)[0])
    .join("");
  return node;
}
const short = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});
export function issueRow(i, columns, starred) {
  const row = el("button", "row");
  row.dataset.key = i.key;
  row.title = i.key + " · " + i.title;
  row.append(
    ...(columns.includes("priority") ? [priority(i.priority)] : []),
    el("span", "key", i.key),
    ...(columns.includes("status") ? [status(i.status)] : []),
    el("span", "name", i.title),
  );
  if (starred) {
    const mark = icon("star", 13);
    mark.classList.add("favorite");
    row.append(mark);
  }
  for (const key of ["team", "project", "type", "target"]) {
    if (!columns.includes(key)) continue;
    const value = i[key] || "—";
    const cell = el("span", "column " + key, value);
    cell.title = label(key) + " · " + value;
    row.append(cell);
  }
  if (
    columns.includes("thread") &&
    ["linked", "current", "archived"].includes(i.link?.stage)
  ) {
    const link = titled(
      el("span", "linked"),
      i.link.stage === "archived" ? "Archived thread" : "Linked thread",
    );
    link.append(icon("chat", 14));
    row.append(link);
  } else if (columns.includes("thread")) row.append(el("span", "thread-space"));
  const updated = new Date(i.updatedAt),
    time = el("time", "date", short.format(updated));
  time.dateTime = i.updatedAt;
  time.title = updated.toLocaleString();
  if (columns.includes("updated")) row.append(time);
  if (columns.includes("assignee")) row.append(person(i.assignee));
  return row;
}

// The host handles navigation only after an explicit click. No image loads,
// inline HTML or credentials in links.
export function webLink(href, text) {
  if (typeof href !== "string" || !/^https?:\/\//i.test(href)) return;
  let url;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  if (
    url.username ||
    url.password ||
    !["http:", "https:"].includes(url.protocol)
  )
    return;
  const b = el("button", "external", text || url.hostname);
  b.title = url.href;
  b.dataset.url = url.href;
  return b;
}
export function markdown(text) {
  const fragment = el("div", "prose");
  function render(parent, tokens, depth = 0) {
    for (const t of tokens) {
      if (t.type === "space" || t.type === "checkbox") continue;
      if (depth > 14) {
        parent.append(t.raw);
        continue;
      }
      if (t.type === "link") {
        parent.append(webLink(t.href, t.text) ?? t.raw);
        continue;
      }
      if (t.type === "br") {
        parent.append(el("br"));
        continue;
      }
      if (t.type === "list") {
        const list = el(t.ordered ? "ol" : "ul");
        if (t.ordered) list.start = t.start;
        for (const item of t.items) {
          const li = el("li");
          const content = el("div");
          if (item.task) {
            li.className = "task" + (item.checked ? " done" : "");
            li.append(
              titled(
                icon(item.checked ? "yes" : "no"),
                item.checked ? "Complete" : "Incomplete",
              ),
            );
          }
          render(content, item.tokens, depth + 1);
          li.append(content);
          list.append(li);
        }
        parent.append(list);
        continue;
      }
      if (t.type === "text" && t.tokens) {
        render(parent, t.tokens, depth + 1);
        continue;
      }
      const tags = {
        heading: "h4",
        paragraph: "p",
        blockquote: "blockquote",
        strong: "strong",
        em: "em",
        del: "del",
        code: "pre",
        codespan: "code",
      };
      if (!Object.hasOwn(tags, t.type)) {
        parent.append(t.type === "text" ? t.text : t.raw);
        continue;
      }
      const part = el(tags[t.type]);
      if (t.tokens) render(part, t.tokens, depth + 1);
      else part.textContent = t.text;
      parent.append(part);
    }
  }
  try {
    render(fragment, marked.lexer(text, { gfm: true, breaks: true }));
  } catch {
    fragment.textContent = text;
  }
  return fragment;
}
