# Upkeep Issues in Codex compared with the web app

Review of the 0.10.0 viewer against Upkeep revision `1fc2974`, the v1 contracts and the Executor tool catalog. The plugin uses the configured Upkeep Executor connection. An operation in the HTTP API alone does not make it available inside Codex.

**High-priority changes in 0.10.0** include server-side filtering and sorting, column controls, local views and favorites, and a reader for investigation reports. Personal settings stay on this Mac because the connector uses a shared identity. Report access depends on installing the matching Executor query.

## Reading an issue

| Area | Web app and API | Codex viewer | Remaining work |
| --- | --- | --- | --- |
| Identity and outcome | Key, title, type, lifecycle, priority, assignee, description, reason, unblock instructions, resolution and verification | Overview and Markdown, key copy, native conversation and draft actions | Type uses a formatted key. Use ticket type display names from `listTicketTypes` for customized installations. |
| Properties | Team, project, creator, dates, schedule, typed fields | More properties shows populated values, including zero and false. Directory lookups supply names and option labels when available. | Show unset required fields and type-specific help via `listFields({typeKey})`. The list uses display names where the directory can resolve them. |
| Discussion | Current visible comments with original attribution and edit metadata | Comments shows newest first, edited markers and older pages. Activity includes comments in context. | No comment composer or edit controls. Deleted bodies and past comment revisions are absent from the public response. |
| History | Creation, transitions with evidence, updates with before and after values | Activity with expandable changes and older pages | Historical parent and project changes can show UUIDs. Label those values and custom-field keys using a bounded lookup. |
| Relationships | Parent, children, related, blocks, blocked by, duplicate of and duplicated by | Linked issues show status, key and title. Follow a target and return to the prior search and page. Unreadable targets are disabled. | A direct web permalink or Copy web link would help when sharing. This needs a configured trusted web origin. |
| Content | Markdown, clickable links, source editing | Headings, lists, tasks, emphasis, code, quotes and explicit HTTP(S) navigation via the host | Richer Markdown rendering is partial. Inline HTML and remote images remain inert. The v1 field attachment endpoints configure ticket types. There is no separate ticket file-upload API in the reviewed spec. |
| Recurrence | Series membership, schedule, history and future occurrences | The individual ticket’s scheduled time only | Expose read access to `ticketSeries` and `seriesHistory` in Executor. A scheduled date alone does not establish recurrence. |
| Investigations | Separate reports, pending/running state, findings, outcomes and inspection evidence | Dedicated tab with up to 50 attempts and a distinct unavailable state | The connector must expose `listInvestigations`. The plugin offers no actions to record inspections, take over work or start a run. |

The viewer requests `getTicketContext` for the visible selection. It returns the latest ten comments and ten activity items, the first ten children and relation references. Older history uses `listComments` and `getActivity`. Additional children use `searchTickets` with the parent UUID. The plugin resolves up to eight parent or relation targets at a time with `getTicket`. This avoids reading every ticket’s discussion and entire graph on every list refresh. A changed snapshot may reset expanded history to the latest entries. The attachment sent with a draft has its own scope and does not automatically include this extra data.

## Finding and organizing work

| Area | Current difference | Best next step |
| --- | --- | --- |
| Filters | Filter chips use the same v1 team, project, status, priority, type, actor, parent, field and date filters before paging. The date picker uses inclusive local days. Parent input takes a UUID. | A key picker could make parent selection easier. |
| Sort and counts | Both UIs group a page at a time. The plugin sends ordering by priority, title, number or any of the four date fields to Upkeep. | Use `countTickets` if adding whole-queue counts per group. |
| List and board | The plugin offers column controls for priority, status, assignee, team, project, type, target, updated date and linked thread. The web app also has type grouping and a board. | A read-only board could reuse the filtered query later. Dragging a card to change status would write to Upkeep. |
| Navigation | The plugin stores favorite keys, named views and columns locally. The web app has a command palette, shared views and account preferences. | Syncing across devices or with the dashboard needs a clear personal identity. Avoid sharing these settings through an Operator account. |
| Freshness | The web app listens to `/api/v1/events` for invalidation hints, then reads authorized data again. The plugin polls the visible view every 30 seconds, catches up on return and pauses around draft selection. | Keep polling until the connector can deliver invalidations. The stream contains no ticket payload. |
| Projects and configuration | Web screens include team and project management, project progress, recurring work, member directory, ticket types and field configuration. Executor exposes several read catalogs but lacks project progress and series operations. | Reuse catalogs in filters. Keep administration in Upkeep. |

## Deliberate boundaries

The plugin does not create, edit, assign or transition tickets, mutate links or post comments. Executor has operations for those changes, including ownership restrictions on comment edits and deletion. They require a separate product decision. The existing agent workflow may use its own authorized tools after a draft is sent. Browsing an issue never submits a draft. Codex manages threads and worktrees.

## Evidence and verification

- Web components under `apps/web/src` include `Detail.tsx`, `Edit.tsx`, `Lifecycle.tsx`, `Activity.tsx`, `Links.tsx`, `Investigations.tsx`, `Repeat.tsx`, `Tickets.tsx`, `Filters.tsx`, `Views.tsx`, `Preferences.tsx`, `Palette.tsx` and `refresh.ts`.
- API coverage comes from `docs/openapi.yaml`, `packages/contracts/src/v1` and `packages/contracts/src/shared/index.ts`. Connector coverage comes from `apps/executor/src/tools.ts` and the connected Upkeep tool list.
- Plugin implementations are in [the list reader](../src/reader.mjs), [detail projection](../src/details.mjs), [viewer](../src/inspector.mjs) and [divider](../src/split.mjs). The [offline browser tests](../demo/ui.test.mjs) use fictional data. [Live verification](../src/verify.mjs) exercises the installed MCP resources and read tools separately.
