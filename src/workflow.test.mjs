import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadWorkflow } from "./workflow.mjs";
import { draftHere } from "./drafts.mjs";

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "workflow-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, ".config", "upkeep-lab");
  mkdirSync(dir, { recursive: true });
  return { home, file: join(dir, "workflow.md") };
}

test("default workflow covers delivery, evidence and follow-ups", (t) => {
  const { home } = fixture(t);
  const workflow = loadWorkflow("DEMO-42", home);
  for (const phrase of [
    "(DEMO-42)",
    "checklist",
    "before and after",
    "Push the issue branch",
    "Open a PR only when I request",
    "tools.upkeep.addComment",
    "tools.upkeep.createTicket",
    "only when I ask",
  ])
    assert.ok(workflow.includes(phrase), phrase);
  assert.doesNotMatch(workflow, /\{\{key\}\}/);
});
test("personal workflow is read per request and never accepts paths as keys", (t) => {
  const { home, file } = fixture(t);
  writeFileSync(file, "For {{key}}, {{key}} only. Leave changes local.");
  assert.equal(
    loadWorkflow("TEST-14", home),
    "For TEST-14, TEST-14 only. Leave changes local.",
  );
  writeFileSync(file, "Review {{key}}");
  assert.equal(loadWorkflow("TEST-15", home), "Review TEST-15");
  assert.throws(() => loadWorkflow("../../other", home));
});
test("invalid overrides never silently revert to a push workflow", (t) => {
  const { home, file } = fixture(t);
  for (const invalid of ["  ", "text\0more", "a".repeat(32769)]) {
    writeFileSync(file, invalid);
    assert.throws(() => loadWorkflow("TEST-1", home), /Invalid workflow/);
  }
});
test("missing workflow blocks implementation only", async () => {
  const app = {
    getHostCapabilities: () => ({
      message: { text: {} },
      experimental: { "openai/message": {} },
    }),
    sendMessage: () => assert.fail("unexpected request"),
  };
  await assert.rejects(
    draftHere(app, { key: "DEMO-17" }, false),
    /Workflow unavailable/,
  );
});
