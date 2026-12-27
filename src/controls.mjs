import { icon } from "./view.mjs";
import { draftHere, supportsDrafts } from "./drafts.mjs";

export function controls(app, el, refreshSoon) {
  const panel = document.documentElement.dataset.surface === "thread";
  let generation = 0;
  async function call(name, args) {
    const result = await app.callServerTool({ name, arguments: args });
    if (result.isError || !result.structuredContent)
      throw Error(result.content?.[0]?.text || "The action did not complete.");
    return result.structuredContent;
  }
  return function draw(container, issue) {
    const id = ++generation;
    if (!issue) return;
    const { key } = issue;
    const active = () => generation === id;
    const note = el("p", "launch-note");
    note.setAttribute("role", "status");
    function message(text, problem = false) {
      note.classList.toggle("problem", problem);
      note.textContent = text;
    }
    function button(label, fn, cls = "primary", glyph) {
      const b = el("button", cls, label);
      if (glyph) b.prepend(icon(glyph, 15));
      b.onclick = fn;
      return b;
    }
    async function perform(name, args = {}) {
      const fields = [...container.querySelectorAll("button,select")];
      container.dataset.busy = "true";
      fields.forEach((b) => (b.disabled = true));
      message(
        name === "upkeep_link_issue"
          ? "Linking this conversation…"
          : "Opening Codex…",
      );
      try {
        const response = await call(name, { key, ...args });
        if (!active()) return;
        if (response.draft) {
          show();
          refreshSoon();
          message(
            "Draft requested. Choose Worktree and a base branch in Codex, then send.",
          );
          return;
        }
        issue.link = response.link;
        if (response.outcome) refreshSoon();
        show();
        if (response.outcome === "already-linked")
          message("This issue already belongs to another conversation.");
      } catch (e) {
        if (active()) message(e.message, true);
      } finally {
        delete container.dataset.busy;
        fields.forEach((b) => (b.disabled = false));
      }
    }
    function show() {
      delete container.dataset.choosing;
      const link = issue.link;
      container.replaceChildren();
      message("");
      if (!link) {
        container.append(button("Start in Codex", choose, "primary", "start"));
        if (panel)
          container.append(
            button(
              "Link to this thread",
              () => perform("upkeep_link_issue"),
              "secondary",
              "link",
            ),
          );
      } else if (link.stage === "current" && panel) {
        container.append(el("div", "workspace", "✓ Linked to this thread"));
      } else if (link.stage === "linked" || link.stage === "current") {
        container.append(
          button(
            "Open thread ↗",
            () => perform("upkeep_open"),
            "primary",
            "chat",
          ),
        );
      } else if (link.stage === "archived") {
        message("Linked thread archived. Restore it in Codex and refresh.");
      } else {
        message(
          link.error || "Link status unavailable. Refresh to retry.",
          true,
        );
      }
      container.append(note);
    }
    function choose() {
      container.dataset.choosing = "true";
      const fresh = button(
        panel ? "Draft in new chat" : "Draft beside issues",
        () => compose(false),
      );
      const current = button(
        "Discuss in this thread",
        () => compose(true),
        "secondary",
      );
      const project = button("New project chat ↗", chooseRepo, "secondary");
      const cancel = button("Cancel", show, "secondary");
      const enabled = supportsDrafts(app);
      const contextNote = el("p", "launch-note");
      const preview = el("details", "workflow");
      preview.hidden = true;
      preview.append(el("summary", "", "Implementation workflow"));
      let snapshot = issue;
      let workflow;
      let composing = false;
      async function compose(inPlace) {
        if (composing) return;
        composing = true;
        const buttons = [...container.querySelectorAll("button")];
        buttons.forEach((b) => (b.disabled = true));
        message("Opening draft…");
        try {
          await draftHere(app, snapshot, inPlace, workflow);
          if (!active()) return;
          show();
          if (!inPlace) refreshSoon();
          message(
            inPlace
              ? "Discussion draft ready. Sending won’t link this thread."
              : "Ticket attached. Check the workspace and add any instructions before sending.",
          );
        } catch {
          if (!active()) return;
          composing = false;
          buttons.forEach((b) => (b.disabled = false));
          project.disabled = fresh.disabled = !workflow;
          message(
            "Couldn’t confirm the draft. Check the composer or choose a project.",
            true,
          );
        }
      }
      fresh.disabled = current.disabled = true;
      message(
        !enabled
          ? "This view doesn’t support in-place drafts."
          : panel
            ? "Start implementation in a fresh chat."
            : "Keep Issues open while you work in a new chat.",
      );
      container.replaceChildren(
        fresh,
        note,
        contextNote,
        preview,
        project,
        el(
          "p",
          "launch-note",
          "Pick a repository, then choose Worktree in Codex.",
        ),
        ...(panel && enabled ? [current] : []),
        cancel,
      );
      project.disabled = true;

      // Prepare context before the destination click. Waiting for the server
      // during that click would consume the gesture required for a split draft.
      contextNote.textContent = "Preparing workflow…";
      Promise.all([
        enabled
          ? call("upkeep_get_issue", { key, includeComments: true }).catch(
              () => null,
            )
          : null,
        call("upkeep_get_workflow", { key }).catch(() => null),
      ]).then(([latest, local]) => {
        if (!active() || !container.contains(fresh)) return;
        if (typeof local?.workflow === "string" && local.workflow.trim()) {
          workflow = local.workflow;
          preview.append(el("pre", "", workflow));
          preview.hidden = false;
        } else {
          message(
            "Workflow unavailable. Check workflow.md and refresh the plugin.",
            true,
          );
        }
        if (latest?.key === key && latest.discussion) {
          snapshot = latest;
          const { items, unavailable, nextOffset } = latest.discussion;
          contextNote.textContent = unavailable
            ? "Ticket only. Comments unavailable."
            : "Includes ticket and " +
              items.length +
              (nextOffset ? "+" : "") +
              (items.length === 1 ? " comment." : " comments.");
        } else {
          contextNote.textContent = enabled
            ? "Using the ticket shown here. Comments unavailable."
            : "";
        }
        project.disabled = !workflow;
        fresh.disabled = !enabled || !workflow;
        current.disabled = !enabled;
      });
    }
    async function chooseRepo() {
      const repo = el("select", "");
      const label = el("label", "", "Repository");
      label.append(repo);
      const start = button("Open draft ↗", () =>
        perform("upkeep_draft", { repository: repo.value }),
      );
      const cancel = button("Back", choose, "secondary");
      const buttons = el("div", "launch-buttons");
      buttons.append(cancel, start);
      repo.add(new Option("Loading repositories…", ""));
      repo.disabled = start.disabled = true;
      repo.onchange = () => {
        start.disabled = !repo.value;
      };
      message(
        "Choose Worktree and your base branch in Codex. Sending the draft asks Codex to link " +
          key +
          " to the new thread.",
      );
      container.replaceChildren(label, note, buttons);
      try {
        const { repositories } = await call("upkeep_projects", {});
        if (!active() || !container.contains(repo)) return;
        repo.replaceChildren(
          new Option("Choose a repository…", ""),
          ...repositories.map((r) => new Option(r.name + " · " + r.path, r.id)),
        );
        repo.disabled = !repositories.length;
        if (repo.disabled)
          message("Add a local Git repository to a Codex project first.", true);
        else repo.focus({ preventScroll: true });
      } catch (e) {
        if (active() && container.contains(repo)) message(e.message, true);
      }
    }
    show();
  };
}
