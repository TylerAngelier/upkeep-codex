# Upkeep Issues in Codex compared with the web app

Review of the 0.9.0 viewer against Upkeep revision `1fc2974`, the v1 contracts and the Executor tool catalog. The plugin uses the configured Upkeep Executor connection. An operation in the HTTP API alone does not make it available inside Codex.

**The next useful improvement is finding the right ticket across the whole queue.** The viewer can now answer who owns an issue, what changed, what blocks it and what people have said. The list still cannot answer “Which high-priority issues in this project are waiting on someone?” without manual scanning. The existing connector can answer that query.

## Reading an issue

| Area | Web app and API | Codex viewer | Remaining work |
| --- | --- | --- | --- |
| Identity and outcome | Key, title, type, lifecycle, priority, assignee, description, reason, unblock instructions, resolution and verification | Overview and Markdown, key copy, native conversation and draft actions | Type uses a formatted key. Use ticket type display names from `listTicketTypes` for customized installations. |
| Properties | Team, project, creator, dates, schedule, typed fields | More properties shows populated values, including zero and false. Directory lookups supply names and option labels when available. | Show unset required fields and type-specific help via `listFields({typeKey})`. List avatars still use actor IDs. |
| Discussion | Current visible comments with original attribution and edit metadata | Comments shows newest first, edited markers and older pages. Activity includes comments in context. | No comment composer or edit controls. Deleted bodies and past comment revisions are absent from the public response. |
| History | Creation, transitions with evidence, updates with before and after values | Activity with expandable changes and older pages | Historical parent and project changes can show UUIDs. Label those values and custom-field keys using a bounded lookup. |
| Relationships | Parent, children, related, blocks, blocked by, duplicate of and duplicated by | Linked issues show status, key and title. Follow a target and return to the prior search and page. Unreadable targets are disabled. | A direct web permalink or Copy web link would help when sharing. This needs a configured trusted web origin. |
| Content | Markdown, clickable links, source editing | Headings, lists, tasks, emphasis, code, quotes and explicit HTTP(S) navigation via the host | Richer Markdown rendering is partial. Inline HTML and remote images remain inert. The v1 field attachment endpoints configure ticket types. There is no separate ticket file-upload API in the reviewed spec. |
| Recurrence | Series membership, schedule, history and future occurrences | The individual ticket’s scheduled time only | Expose read access to `ticketSeries` and `seriesHistory` in Executor. A scheduled date alone does not establish recurrence. |
| Investigations | Separate reports, pending/running state, findings, outcomes and inspection evidence | Ordinary ticket comments, events and outcomes only | Expose `listInvestigations` for a read-only section. Reports are distinct from comments and from the linked Codex conversation. Keep inspection and takeover separate. |

The viewer requests `getTicketContext` for the visible selection. It returns the latest ten comments and ten activity items, the first ten children and relation references. Older history uses `listComments` and `getActivity`. Additional children use `searchTickets` with the parent UUID. The plugin resolves up to eight parent or relation targets at a time with `getTicket`. This avoids reading every ticket’s discussion and entire graph on every list refresh. A changed snapshot may reset expanded history to the latest entries. The attachment sent with a draft has its own scope and does not automatically include this extra data.

## Finding and organizing work

| Area | Current difference | Best next step |
| --- | --- | --- |
| Filters | Codex has text, key, All, Active and Closed. The v1 query accepts teams, project, individual statuses, priorities, types, assignee, creator, parent, custom fields and ranges for created, updated, scheduled and resolved dates. | Add removable filters for project, team, status, priority and assignee first. Send them to `searchTickets` before paging. Allow an explicit person or Unassigned. The connector’s Operator may differ from the person using Codex. |
| Sort and counts | Codex fixes updated time descending. Both UIs group a page at a time. A group count does not describe the entire backlog. | Offer ascending and descending priority, title, number and the four date fields. Use `countTickets` when displaying totals across pages, and label page counts clearly. |
| List and board | The web UI has type grouping, a board, drag transitions and configurable columns such as target and type. Codex has a grouped list, linked-chat indicators and a resizable reader. | Add type grouping and optional columns first. A read-only board can reuse the same filtered query later. Dragging a card to change status is a write. |
| Navigation | The web app has a command palette, starred items, saved views, personal preferences and direct links. Codex has search shortcuts, issue mentions and conversation links. | Start with local filter presets or recent queries if useful. Syncing web views, stars and preferences needs connector support and a clear user identity. Avoid silently sharing personal state through an Operator account. |
| Freshness | The web app listens to `/api/v1/events` for invalidation hints, then reads authorized data again. The plugin polls the visible view every 30 seconds, catches up on return and pauses around draft selection. | Keep polling until the connector can deliver invalidations. The stream contains no ticket payload. |
| Projects and configuration | Web screens include team and project management, project progress, recurring work, member directory, ticket types and field configuration. Executor exposes several read catalogs but lacks project progress and series operations. | Reuse catalogs in filters. Keep administration in Upkeep. |

## Deliberate boundaries

The plugin does not create, edit, assign or transition tickets, mutate links or post comments. Executor has operations for those changes, including ownership restrictions on comment edits and deletion. They require a separate product decision. The existing agent workflow may use its own authorized tools after a draft is sent. Browsing an issue never submits a draft. Codex manages threads and worktrees.

## Evidence and verification

- Web components under `apps/web/src` include `Detail.tsx`, `Edit.tsx`, `Lifecycle.tsx`, `Activity.tsx`, `Links.tsx`, `Investigations.tsx`, `Repeat.tsx`, `Tickets.tsx`, `Filters.tsx`, `Views.tsx`, `Preferences.tsx`, `Palette.tsx` and `refresh.ts`.
- API coverage comes from `docs/openapi.yaml`, `packages/contracts/src/v1` and `packages/contracts/src/shared/index.ts`. Connector coverage comes from `apps/executor/src/tools.ts` and the connected Upkeep tool list.
- Plugin implementations are in [the list reader](../src/reader.mjs), [detail projection](../src/details.mjs), [viewer](../src/inspector.mjs) and [divider](../src/split.mjs). The [offline browser tests](../demo/ui.test.mjs) use fictional data. [Live verification](../src/verify.mjs) exercises the installed MCP resources and read tools separately.
