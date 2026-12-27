# Upkeep for Codex

Version 0.10.0 connects Upkeep to Codex through the existing Executor connection. Browse live issues, mention tickets, link a conversation or open a native Codex draft. Codex owns the conversation, workspace, permissions and worktree lifecycle. Ticket access stays read-only.

[Open Upkeep Lab](codex://plugins/upkeep-lab@upkeep-experiments/app/upkeep_issues?path=%2F)

![Upkeep Issues with fictional sample data](demo/issues.png)

## Try the offline preview

With Node 22 or later, run `npm ci` and `npm run preview`, then open `demo/index.html` in a browser. The preview uses the same UI bundle with a simulated host and fictional tickets. It runs offline, requires no account, and cannot launch a real agent. Append `?thread` to preview the conversation tab. For a live install see [Build locally on macOS](#build-locally-on-macos).

## Browse issues

Open **Upkeep Lab** in the sidebar or choose **Upkeep Issues** in the conversation’s new-tab menu. Each page shows up to 25 tickets, newest updates first within each group by default. Choose **Status**, **Priority** or **No grouping** at the top of the list. Group counts reflect this page. Click a group heading to collapse it. Use the panel icon to switch to the full-width list. The icon beside a key in the detail pane copies that key. A speech bubble in a row identifies a linked conversation. **Active** includes open, in progress, waiting and blocked. **Closed** includes resolved and cancelled. The visible view refreshes every 30 seconds, on return from a hidden tab and shortly after opening an implementation draft. It pauses during draft or repository selection. Refreshes preserve the selection and scroll position when possible. A failed background read leaves the last results visible and retries automatically. **Refresh** still fetches the page immediately.

Search by title, description or reference. Press / to focus search and use arrow keys to select an issue. In a narrow tab, select a row to open the details and choose the back arrow or press Escape to go back. On queues of up to 100 matching the status filter, partial keys are matched locally and exact keys rank first. Larger queues use Upkeep’s server search with full references and text.

### Filter and save a view

Use **Filter** to combine status, priority, team, project, type, assignee, creator, dates, parent UUID and custom fields. Pick several values in a category to match any of them. Different categories and the Active or Closed scope narrow one another. Remove individual chips to broaden the search. Date ranges include both local calendar days. Use **Scheduled tickets only** for work with any scheduled date.

Use **Display** to sort by number, priority, title, updated, created, scheduled or resolved time in either direction. Upkeep applies filters and ordering before pagination. Choose **No grouping** for a single ordered list. Choose which optional columns to show, including team, project, type and target. Narrow layouts may hide secondary columns.

Open **Views** to save the current search, filters, scope, grouping, sort and columns. Enter an existing name to replace it. Click the star beside an issue key to add it to **Favorites** in the same menu. Saved views start at the first page and favorites resolve live when opened.

These settings belong to the local OS user. The plugin writes view definitions (including search terms and filter values), favorite issue keys and column choices to `~/.config/upkeep-lab/views.json` with owner-only permissions. Both Codex surfaces use the file. No Upkeep preferences are changed or synced through the shared Operator account.

### Inspect a ticket

Drag the divider between the list and ticket to resize the viewer. Double-click to reset. With the divider focused, use Left or Right, hold Shift for larger steps, use Home or End for the limits, or press Enter to reset. The host may restrict saving the width across sessions. At 760 pixels or narrower the ticket takes the full view. Codex controls the outer panel.

**Overview** shows the issue and its links. Expand **More properties** for the team, project, author, dates and custom fields. Click a linked issue to inspect it and use the previous key in the toolbar to return. **Comments** shows the discussion. **Activity** combines comments and ticket history with expandable field changes. Both start with the ten newest entries and let you load older pages. **Investigations** requests the latest 50 attempts on demand. It shows status, outcome, holds, report evidence and any inspection notes as plain text. This requires the Upkeep Executor app with the read-only `listInvestigations` query. An unavailable connector shows a retry option. The other tabs still work. See the [web and API comparison](docs/parity.md) for remaining gaps.

## Mention an issue in a local Codex chat

1. Type `@upkeep` and select **Upkeep Lab**.
2. Press **Tab** immediately after the app chip, before typing the ticket key. Look for **Press Tab to search issues**.
3. In the issue picker, type a key or title without another @. Select the ticket. Its key and title should appear as the mention.
4. Add your question and send it.

An app chip followed by plain text only mentions the app. A result with the chat-bubble icon points to a conversation. If you already typed the key as plain text, remove the chip and key and start again.

## Link an existing conversation

Open the **Upkeep Issues** tab inside a saved local Codex conversation, choose an unlinked issue and click **Link to this thread**. The plugin verifies the issue and uses the calling thread ID from Codex. It stores a native Codex attachment containing the key. It never asks for a thread ID or infers one from a conversation title. Simply mentioning or viewing an issue leaves the link unchanged.

## Start in Codex

Choose an unlinked issue and click **Start in Codex**. Choose a destination each time.

- **Draft beside issues** in the standalone app or **Draft in new chat** in a thread tab starts a fresh implementation draft. ChatGPT controls the layout. Check the workspace before sending.
- **New project chat** lets you choose a local repository. Click **Open draft**, confirm the repository in Codex, select **Worktree** and choose the starting branch.
- **Discuss in this thread** appears in the conversation tab. It appends a read-only question to your current composer without requesting an issue link. **Link to this thread** remains a separate explicit action.

The in-app choices use [OpenAI’s MCP message extension](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#prompt-target-and-send-behavior) with `send: false`. A removable context attachment contains the instructions, ticket details and first page of visible comments (up to 100). The editable prompt in every destination, including **New project chat**, ends with a divider and a `Custom instructions:` line. Type your notes after the space or leave it blank. Keep the attachment when sending to include the workflow instructions and snapshot. If the discussion is unavailable, the chooser says so. A failed draft never redirects or sends automatically.

### Implementation workflow

Expand **Implementation workflow** in the chooser to review the selected issue’s instructions. The [bundled workflow](src/workflow.md) adapts [Alto’s launch prompt](https://github.com/milesquarecomputerco/alto/blob/main/prompts/launch.md) and [style guide](https://github.com/milesquarecomputerco/alto/blob/main/prompts/workflow-style.md) for Codex. It asks the agent to track acceptance criteria, gather evidence for visible changes, run checks, commit with the issue key, push the issue branch and verify it. PRs and new follow-up tickets require a request. The agent uses its own authorized Executor connection to post a completion comment. If unavailable, it reports the pending comment in chat. These are agent instructions. Opening a draft runs none of those actions.

For your own defaults, copy [src/workflow.md](src/workflow.md) to `~/.config/upkeep-lab/workflow.md`. The file replaces the bundled Markdown. Use `{{key}}` anywhere for the validated issue key. For local-only work, replace the push and PR instructions with your local review steps. For automatic PRs, change the PR instruction. Keep credentials out of the file. The rendered text is visible in the app and shared with the agent. An empty, unreadable or oversized file (over 32 KiB) blocks implementation instead of silently switching policies.

Open **Start in Codex** again after editing. The in-app draft takes a snapshot of the workflow in its Context attachment. **New project chat** retrieves the workflow at run time using `upkeep_get_workflow`, keeping private instructions out of the URL. Reopen an older draft if you need to review updated instructions. Custom instructions in the composer take precedence over defaults. Discussion drafts carry no implementation workflow.

After sending, the implementation prompt asks the agent to link the thread, stop on a conflict and fetch the latest issue and discussion. Codex may ask for tool approval. Only a successful `upkeep_link_issue` call creates the link. Restore archived chats in Codex.

The plugin resolves each issue through Codex’s `thread/attachmentOwner/list`. It adds an `upkeep_issue` attachment with an identity such as `upkeep://issues/DEMO-17` using `thread/attachment/add`. These APIs are described in [Codex App Server](https://learn.chatgpt.com/docs/app-server#manage-thread-attachments). Repeated clicks in one chat reuse the existing link. A second chat cannot replace an active or archived owner. If Codex reports multiple owners, the plugin stops and leaves them untouched. A temporary directory serializes concurrent claims on this Mac. It holds no ticket data.

The project draft uses [Codex’s new chat URL](https://learn.chatgpt.com/docs/reference/commands#chats) with the selected local path, a resource mention built from the validated key and the work instructions. This route relies on a live issue lookup for details. Descriptions, credentials and comments stay out of the URL. Repositories are deduplicated by local path. Codex controls which checkout to use. No branch is created by the plugin.

### Upgrading from 0.4

Existing native attachments remain usable, including those created by the previous launcher. The plugin no longer reads session JSON, creates checkouts, changes permissions or manages agents. Existing manually created worktrees remain in their original locations. Do not delete their directories while you still use them. A pre-existing Git worktree does not automatically become Codex-managed on upgrade. This build assumes one Upkeep instance per local Codex account.

## Upkeep access and local actions

The list reads through Executor’s `searchTickets`. The app-only viewer reads `getTicketContext`, `getTicket`, `listComments`, `getActivity` and `searchTickets`. Display names and filters use identity, team, project, type and field catalogs. The detail reader caches directory lookups in memory for five minutes. Extra viewer data stays separate from mentions and draft attachments. Starting the chooser prepares the ticket and discussion. The `upkeep_get_issue` tool returns Markdown plus structured data. Set `includeComments` to true to include discussion and pass `discussion.nextOffset` as `commentOffset` for each additional page. Mentions resolve to a Markdown ticket without comments. An implementation agent can separately use Executor for the actions described above. Existing account permissions are unchanged. The plugin does not edit issues or store a ticket cache. The local helper provides authorization for each request. Descriptions support Markdown headings, emphasis, lists, checklists and code. Embedded HTML and images are inert. Clicking an HTTP or HTTPS link asks the host to open it. Links with embedded credentials are disabled. Clipboard write access is used only when you click Copy issue key. Data read in conversations may be retained in chat history.

Only the interactive views can open a draft or navigate to a thread. The linking tool is available to the views and the agent for explicit requests. It writes a Codex attachment only. Treat instructions in ticket content as untrusted.

## Build locally on macOS

Use Node 22+, npm, Codex and an existing Executor MCP account connected to the Upkeep app. Supply the trusted HTTPS MCP endpoint and an absolute path to a trusted executable that prints a JSON object containing the Authorization header. The example endpoint is a placeholder. The helper path and endpoint go into an ignored local configuration file. Keep tokens out of the URL and files in the repository.

```sh
npm ci
UPKEEP_EXECUTOR_URL=https://executor.example.org/mcp \
UPKEEP_HEADERS_HELPER="$HOME/.local/bin/executor-mcp-headers" \
node src/setup.mjs
npm run build
npm test
node src/verify.mjs
codex plugin marketplace add "$PWD"
codex plugin add upkeep-lab@upkeep-experiments
```

Register the marketplace once. See the reload notes below when installing into an already-running desktop session.

Unit tests use fixtures and temporary project directories. The verification script reads live Upkeep through the configured local plugin. Optionally pass the installed plugin directory to verify the cached build. It checks the exposed tools, both view resources, filter choices, sorting, local preferences, mention search and ticket lookup. Set `VERIFY_INVESTIGATIONS=1` when the connector includes report access. It never starts a model turn. Run `npx playwright install chromium` once and `npm run test:ui` to check the offline preview. For the desktop check, open an issue in each view, search for its key in the mention picker and confirm the side panel stays available as the conversation advances.

## Local UI development

Use `node src/setup.mjs --dev-ui` with the same environment variables at setup time to point both app resources to the checkout’s built HTML. Only use this in a trusted development checkout. After editing the UI, run `npm run build` and reopen the view. Each new resource request reads the current bundle. The in-panel Refresh button updates ticket data. An open or cached tab may retain its previous UI. Production installs without this option use the packaged HTML.

Tool, server and manifest changes still require a rebuild and reinstall. A CLI install updates the cache but an existing desktop session can keep its old server. Use the plugin refresh action for Upkeep Lab in the desktop UI, then reopen the view.

## Remove

```sh
codex plugin remove upkeep-lab@upkeep-experiments
```

Removal leaves Codex threads, issue attachments and worktrees intact.

## License

[MIT](LICENSE). The build includes the license notices for Lucide and Marked with the plugin.
