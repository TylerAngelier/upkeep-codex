import { el, icon, label, issueRow } from "./view.mjs";

const $ = (id) => document.getElementById(id);
const defaults = ["priority", "status", "thread", "updated", "assignee"];
const scheduledFrom = "0001-01-01T00:00:00.000Z";
const initialSort = { field: "updatedAt", direction: "desc" };
const sorts = {
  updatedAt: "Updated",
  createdAt: "Created",
  scheduledAt: "Scheduled",
  resolvedAt: "Resolved",
  priority: "Priority",
  title: "Title",
  number: "Issue number",
};
const names = {
  teamIds: "Team",
  projectId: "Project",
  statuses: "Status",
  priorities: "Priority",
  typeKeys: "Type",
  assignedTo: "Assignee",
  createdBy: "Creator",
  parentId: "Parent",
};
const fixed = (values) => values.map((v) => [v, label(v)]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function button(name, click, kind = "") {
  const b = el("button", kind, name);
  b.onclick = click;
  return b;
}
function select(title, options, selected, apply) {
  const row = el("label", "option", title);
  const field = el("select");
  field.setAttribute("aria-label", title);
  for (const [value, name] of options) field.add(new Option(name, value));
  field.value = selected;
  field.onchange = () => apply(field.value);
  row.append(field);
  return row;
}
function toggle(text, active, apply) {
  const row = el("label", "option");
  const box = el("input");
  box.type = "checkbox";
  box.checked = active;
  box.onchange = () => apply(box.checked);
  row.append(box, el("span", "", text));
  return row;
}
function section(title) {
  const block = el("details", "category");
  block.append(el("summary", "", title));
  return block;
}
function localDay(value) {
  if (!value) return "";
  const day = new Date(value);
  return new Date(day.getTime() - day.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function toolbar(app, { read, apply, reload, redraw, visit }) {
  const menu = $("menu");
  let anchor,
    where = {},
    sort = initialSort,
    columns = defaults,
    settings = { views: [], favorites: [] },
    key = "",
    ready = false,
    toastTimer;
  let choices = {},
    fields = [],
    missing = [],
    loaded = false;
  const favorite = (k) => settings.favorites.includes(k);
  function notify(text) {
    $("toast").textContent = text;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), 4000);
  }
  async function call(name, args = {}) {
    const r = await app.callServerTool({ name, arguments: args });
    if (r.isError || !r.structuredContent) throw Error();
    return r.structuredContent;
  }
  function star() {
    const b = $("star"),
      on = favorite(key);
    b.disabled = !ready || !key;
    b.setAttribute("aria-pressed", String(on));
    b.title = on ? "Remove favorite" : "Add favorite";
    b.setAttribute("aria-label", b.title);
  }
  let pending = false;
  async function save(change) {
    if (pending || !ready) return false;
    pending = true;
    version++;
    try {
      settings = await call("upkeep_save_preferences", { change });
      star();
      redraw();
      return true;
    } catch {
      notify("Couldn’t save local settings. Try again.");
      return false;
    } finally {
      pending = false;
    }
  }
  $("star").onclick = () =>
    save({ action: "star", key, enabled: !favorite(key) });
  let version = 0;
  async function sync() {
    if (pending) return;
    const id = ++version;
    try {
      const next = await call("upkeep_preferences");
      if (id !== version || pending) return;
      const changed = !same(settings, next);
      settings = next;
      if (!ready) columns = settings.columns ?? defaults;
      ready = true;
      star();
      if (changed) redraw();
    } catch {
      if (!ready) notify("Local views unavailable. Reopen Views to retry.");
    }
  }
  let loadingCatalog = false,
    refreshed = 0;
  async function catalog() {
    if (loadingCatalog) return;
    loadingCatalog = true;
    try {
      const c = await call("upkeep_catalogs");
      const persons = c.listIdentities.map((i) => [i.actor, i.displayName]);
      choices = {
        statuses: fixed([
          "open",
          "in_progress",
          "waiting",
          "blocked",
          "resolved",
          "cancelled",
        ]),
        priorities: fixed(["critical", "high", "normal", "low"]),
        teamIds: c.listTeams.map((i) => [i.id, i.name]),
        projectId: [
          [null, "No project"],
          ...c.listProjects.map((i) => [i.id, i.name]),
        ],
        typeKeys: c.listTicketTypes.map((i) => [i.key, i.name]),
        assignedTo: [[null, "Unassigned"], ...persons],
        createdBy: persons,
      };
      fields = c.listFields;
      missing = c.missing;
      loaded = true;
      refreshed = Date.now();
      chips();
      redraw();
      if (
        menu.matches(":popover-open") &&
        anchor === $("filters") &&
        !menu.querySelector("details")
      )
        filters();
    } catch {
      notify("Couldn’t load filter options.");
      if (!loaded && anchor === $("filters")) {
        heading("Filter issues");
        menu.append(button("Retry loading options", catalog));
      }
    } finally {
      loadingCatalog = false;
    }
  }
  function valueName(k, v) {
    return (
      choices[k]?.find(([value]) => same(value, v))?.[1] ??
      (v === null ? "None" : typeof v === "object" ? v.id : String(v))
    );
  }
  function row(i) {
    return issueRow(
      {
        ...i,
        team:
          choices.teamIds?.find(([id]) => id === i.teamId)?.[1] ?? i.teamKey,
        project: valueName("projectId", i.projectId ?? null),
        type: valueName("typeKeys", i.type),
        assignee: i.assignee
          ? valueName("assignedTo", { type: i.assigneeType, id: i.assignee })
          : null,
      },
      columns,
      favorite(i.key),
    );
  }
  function chips() {
    const host = $("chips");
    host.replaceChildren();
    function chip(text, remove) {
      const b = button(
        text,
        () => {
          remove();
          changed();
        },
        "chip",
      );
      b.title = "Remove " + text;
      b.setAttribute("aria-label", b.title);
      b.append(icon("close", 12));
      host.append(b);
    }
    for (const [k, v] of Object.entries(where)) {
      if (k === "fields") {
        for (const [field, value] of Object.entries(v)) {
          const f = fields.find((d) => d.key === field);
          chip(
            (f?.name ?? field) +
              " · " +
              (f?.kind.options?.find((o) => o.key === value)?.label ?? value),
            () => {
              delete v[field];
              if (!Object.keys(v).length) delete where.fields;
            },
          );
        }
      } else if (k in sorts) {
        chip(
          v.from === scheduledFrom && !v.to
            ? "Scheduled only"
            : sorts[k] +
                " · " +
                (v.from === scheduledFrom ? "…" : localDay(v.from) || "…") +
                " – " +
                (localDay(v.to) || "…"),
          () => delete where[k],
        );
      } else
        for (const item of Array.isArray(v) ? v : [v]) {
          chip(names[k] + " · " + valueName(k, item), () =>
            removeValue(k, item),
          );
        }
    }
    if (host.childElementCount > 1)
      host.append(
        button(
          "Clear filters",
          () => {
            where = {};
            changed();
          },
          "clear",
        ),
      );
    if (!same(sort, initialSort))
      host.append(
        button(
          sorts[sort.field] + (sort.direction === "asc" ? " ↑" : " ↓"),
          () => open($("display"), display),
          "chip",
        ),
      );
    $("filters").setAttribute(
      "aria-pressed",
      String(!!Object.keys(where).length),
    );
  }
  function removeValue(k, value) {
    if (Array.isArray(where[k])) {
      where[k] = where[k].filter((v) => !same(v, value));
      if (where[k].length) return;
    }
    delete where[k];
  }
  function changed() {
    chips();
    reload();
  }
  function heading(text) {
    const title = el("div", "menu-head", text);
    const close = button("", () => menu.hidePopover(), "icon");
    close.append(icon("close"));
    close.setAttribute("aria-label", "Close menu");
    title.append(close);
    menu.replaceChildren(title);
  }
  function filters() {
    heading("Filter issues");
    if (!loaded) {
      menu.append(el("p", "hint", "Loading options…"));
      return;
    }
    if (missing.length)
      menu.append(
        button("Some options unavailable · Retry", async () => {
          await catalog();
          filters();
        }),
      );
    for (const [k, items] of Object.entries(choices)) {
      const multiple = [
        "teamIds",
        "typeKeys",
        "priorities",
        "statuses",
      ].includes(k);
      const group = section(names[k]);
      if (!items.length) group.append(el("p", "hint", "No options"));
      for (const [v, name] of items) {
        const on = multiple ? where[k]?.includes(v) : same(where[k], v);
        const item = toggle(name, !!on, (checked) => {
          if (!checked) removeValue(k, v);
          else if (multiple) where[k] = [...(where[k] ?? []), v];
          else {
            where[k] = v;
            for (const input of group.querySelectorAll("input[type=checkbox]"))
              input.checked = input === item.querySelector("input");
          }
          changed();
        });
        group.append(item);
      }
      if (items.length > 8) {
        const input = el("input", "entry");
        input.type = "search";
        input.placeholder = "Find " + names[k].toLowerCase();
        input.setAttribute("aria-label", input.placeholder);
        input.oninput = () => {
          for (const r of group.querySelectorAll("label"))
            r.hidden = !r.textContent
              .toLowerCase()
              .includes(input.value.toLowerCase());
        };
        group.firstChild.after(input);
      }
      menu.append(group);
    }
    const dates = section("Dates");
    const scheduled = toggle(
      "Scheduled tickets only",
      where.scheduledAt?.from === scheduledFrom,
      (checked) => {
        if (checked)
          where.scheduledAt = { ...where.scheduledAt, from: scheduledFrom };
        else if (where.scheduledAt?.to)
          where.scheduledAt = { to: where.scheduledAt.to };
        else delete where.scheduledAt;
        dates.querySelector('[aria-label="Scheduled from"]').value = "";
        changed();
      },
    );
    dates.append(scheduled);
    for (const k of ["createdAt", "updatedAt", "scheduledAt", "resolvedAt"]) {
      const line = el("div", "date-pair");
      line.append(el("span", "", sorts[k]));
      for (const end of ["from", "to"]) {
        const input = el("input");
        input.type = "date";
        input.setAttribute("aria-label", sorts[k] + " " + end);
        input.value =
          where[k]?.[end] === scheduledFrom ? "" : localDay(where[k]?.[end]);
        input.onchange = () => {
          const r = { ...where[k] };
          if (input.value)
            r[end] = new Date(
              input.value + (end === "from" ? "T00:00:00" : "T23:59:59.999"),
            ).toISOString();
          else delete r[end];
          if (r.from && r.to && r.from > r.to) {
            input.value = localDay(where[k]?.[end]);
            notify("The end date must follow the start date.");
            return;
          }
          if (k === "scheduledAt" && end === "from")
            scheduled.querySelector("input").checked = false;
          if (!r.from && !r.to) delete where[k];
          else where[k] = r;
          changed();
        };
        line.append(input);
      }
      dates.append(line);
    }
    menu.append(dates);
    const parent = section("Parent");
    const input = el("input", "entry");
    input.placeholder = "Parent ticket UUID";
    input.setAttribute("aria-label", "Parent ticket UUID");
    input.value = where.parentId ?? "";
    const setParent = (v) => {
      where.parentId = v;
      changed();
      menu.hidePopover();
    };
    parent.append(
      input,
      button("Apply parent", () => {
        if (
          /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
            input.value.trim(),
          )
        )
          setParent(input.value.trim());
        else notify("Enter a valid parent UUID.");
      }),
      button("No parent", () => setParent(null)),
    );
    menu.append(parent);
    if (fields.length) {
      const custom = section("Custom fields");
      for (const f of fields) {
        const kind = f.kind.type;
        const set = (v) => {
          where.fields ??= {};
          where.fields[f.key] = v;
          changed();
          menu.hidePopover();
        };
        const options =
          f.kind.options?.map((o) => [o.key, o.label]) ??
          (kind === "boolean"
            ? [
                ["true", "Yes"],
                ["false", "No"],
              ]
            : null);
        if (options)
          custom.append(
            select(
              f.name,
              [["", "Any"], ...options],
              String(where.fields?.[f.key] ?? ""),
              (v) => {
                if (v) set(kind === "boolean" ? v === "true" : v);
                else if (where.fields) {
                  delete where.fields[f.key];
                  if (!Object.keys(where.fields).length) delete where.fields;
                  changed();
                }
              },
            ),
          );
        else {
          const form = el("form", "option");
          const field = el("input", "entry");
          field.type = kind === "number" ? "number" : "text";
          field.step = "any";
          field.required = true;
          field.placeholder = f.name;
          field.setAttribute("aria-label", f.name);
          field.value = where.fields?.[f.key] ?? "";
          const add = el("button", "", "Apply");
          form.onsubmit = (e) => {
            e.preventDefault();
            set(kind === "number" ? field.valueAsNumber : field.value);
          };
          form.append(field, add);
          custom.append(form);
        }
      }
      menu.append(custom);
    }
    menu.append(
      button(
        "Clear filters",
        () => {
          where = {};
          changed();
          filters();
        },
        "clear",
      ),
    );
  }
  function display() {
    heading("Display");
    menu.append(
      select("Sort by", Object.entries(sorts), sort.field, (field) => {
        sort = { ...sort, field };
        changed();
      }),
      select(
        "Direction",
        [
          ["asc", "Ascending"],
          ["desc", "Descending"],
        ],
        sort.direction,
        (direction) => {
          sort = { ...sort, direction };
          changed();
        },
      ),
    );
    menu.append(el("p", "hint", "Visible columns"));
    for (const k of [
      "priority",
      "status",
      "team",
      "project",
      "type",
      "target",
      "thread",
      "updated",
      "assignee",
    ]) {
      const option = toggle(
        k === "thread" ? "Linked thread" : label(k),
        columns.includes(k),
        async (on) => {
          const next = on ? [...columns, k] : columns.filter((v) => v !== k);
          for (const b of menu.querySelectorAll("input[type=checkbox]"))
            b.disabled = true;
          if (await save({ action: "columns", columns: next })) {
            columns = next;
            redraw();
          } else option.querySelector("input").checked = !on;
          if (anchor === $("display"))
            for (const b of menu.querySelectorAll("input[type=checkbox]"))
              b.disabled = false;
        },
      );
      menu.append(option);
    }
  }
  function current() {
    return { where, sort, columns, ...read() };
  }
  function views() {
    heading("Views");
    if (!ready) {
      menu.append(
        button("Retry loading views", async () => {
          await sync();
          views();
        }),
      );
      return;
    }
    const form = el("form", "option");
    const input = el("input", "entry");
    input.maxLength = 100;
    input.placeholder = "Name this view";
    input.setAttribute("aria-label", input.placeholder);
    input.required = true;
    const submit = el("button", "save", "Save");
    input.oninput = () =>
      (submit.textContent = settings.views.some(
        (v) => v.name === input.value.trim(),
      )
        ? "Replace"
        : "Save");
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (
        input.value.trim() &&
        (await save({
          action: "save",
          view: { ...current(), name: input.value.trim() },
        }))
      )
        views();
    };
    form.append(input, submit);
    menu.append(form);
    menu.append(el("p", "hint", "Saved on this Mac"));
    if (!settings.views.length)
      menu.append(
        el("p", "empty-line", "Save the current filters, sort and columns."),
      );
    for (const v of settings.views) {
      const line = el("div", "saved");
      const load = button(v.name, () => {
        restore(v);
        menu.hidePopover();
        apply(v);
      });
      const remove = button(
        "",
        async () => {
          if (remove.dataset.confirm) {
            if (await save({ action: "remove", name: v.name })) views();
          } else {
            remove.dataset.confirm = "yes";
            remove.textContent = "Delete?";
          }
        },
        "clear",
      );
      remove.append(icon("trash"));
      remove.setAttribute("aria-label", "Delete " + v.name);
      line.append(load, remove);
      menu.append(line);
    }
    menu.append(el("p", "hint", "Favorites"));
    if (!settings.favorites.length)
      menu.append(el("p", "empty-line", "Star a ticket to keep it here."));
    for (const k of settings.favorites) {
      const line = el("div", "saved");
      const open = button(k, () => {
        menu.hidePopover();
        visit(k);
      });
      const remove = button("", async () => {
        if (await save({ action: "star", key: k, enabled: false })) views();
      });
      remove.append(icon("star"));
      remove.classList.add("favorite");
      remove.setAttribute("aria-label", "Remove " + k);
      line.append(open, remove);
      menu.append(line);
    }
  }
  function restore(view) {
    where = structuredClone(view.where ?? {});
    sort = view.sort ?? initialSort;
    columns = view.columns ?? columns;
    chips();
  }
  function position() {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    menu.style.top = r.bottom + 5 + "px";
    menu.style.left =
      Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.left)) + "px";
    menu.style.maxHeight = Math.max(90, innerHeight - r.bottom - 14) + "px";
  }
  menu.addEventListener("toggle", () => {
    if (anchor)
      anchor.setAttribute(
        "aria-expanded",
        String(menu.matches(":popover-open")),
      );
  });
  function open(b, draw) {
    anchor = b;
    draw();
    menu.setAttribute("aria-label", b.title);
    menu.showPopover();
    position();
    menu
      .querySelector("input,select,summary,button")
      ?.focus({ preventScroll: true });
  }
  for (const [id, draw] of Object.entries({ views, display, filters })) {
    const b = $(id);
    b.popoverTargetElement = menu;
    b.popoverTargetAction = "show";
    b.setAttribute("aria-haspopup", "dialog");
    b.onclick = () => {
      open(b, draw);
      if (id === "filters" && (!loaded || Date.now() - refreshed > 300000))
        catalog();
    };
  }
  window.addEventListener("resize", position);
  return {
    row,
    current,
    restore,
    query: () => ({ where, sort }),
    select: (k) => {
      key = k;
      star();
    },
    start() {
      sync();
      catalog();
      window.addEventListener("focus", sync);
    },
  };
}
