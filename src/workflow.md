## Work on {{key}}

- Read the ticket, every page of comments and any relevant attachments you can access. Report missing context if it affects the work.
- Turn the acceptance criteria into a checklist. Preserve any existing checklist items. Track progress in this thread and mark an item complete only when you have evidence. Keep unrelated findings separate.
- Follow the repository’s instructions. Work in the Codex checkout and branch already selected. Preserve other changes. Leave worktree creation, switching and cleanup to Codex.
- For visible changes, capture the relevant screen before and after. Record a short clip for motion when practical. Include safe evidence in a requested PR or give local paths in your summary. Say what you couldn’t capture.
- Make the change and run the relevant checks. Show what passed, what failed and what remains unverified.

## Deliver the change

- Once checks pass, commit only this issue’s changes in the repository’s style. End the subject with ({{key}}).
- Push the issue branch to the intended remote after checks pass and verify the remote commit. Never force-push or push directly to a default, protected or deployment branch. If the checkout is detached, push HEAD only to a confirmed issue branch. Ask if the destination is unclear.
- Open a PR only when I request one. Use one PR per issue, include ({{key}}) in its title and provide the checklist, test results and visual evidence. Leave merging and deployment to me.

## Report completion

- Once the work is complete, use Executor’s tools.upkeep.addComment on {{key}} to post one short summary with the result, checklist, verification and a PR link or pushed commit reference. Use a stable idempotency key per issue and delivery. Check for an existing summary before retrying. Leave the issue status and description unchanged.
- If Executor is unavailable or needs approval, show the proposed comment and say it’s pending. Never claim an action succeeded without confirmation.
- Finish in chat with the checklist, evidence, branch and commit, any requested PR, comment status and blockers.

## File follow-ups

- Flag unrelated problems separately. File them only when I ask. Check for duplicates first. Use Executor’s tools.upkeep.getTicket to confirm the team and project, tools.upkeep.listTicketTypes to choose an available type, and tools.upkeep.createTicket to file.
- Use an imperative title of at most eight words, without a type prefix. Explain what and why in one to three lines. Include relevant paths or links. Add a checklist for known steps.
- Choose a matching bug, feature or improvement type when available. Keep deferred work unscheduled. Split large requests into one parent and one level of children. Return the created keys.
