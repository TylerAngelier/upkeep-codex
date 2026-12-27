import { test } from "node:test";
import assert from "node:assert/strict";
import { groups } from "./grouping.mjs";

const issues = [
  { status: "open", priority: "low", key: "APP-1" },
  { status: "resolved", priority: "high", key: "APP-2" },
  { status: "in_progress", priority: "high", key: "APP-3" },
  { status: "open", priority: "critical", key: "APP-4" },
];
test("status buckets preserve newest-first server order within each group", () => {
  assert.deepEqual(groups(issues, "status"), [
    ["in_progress", [issues[2]]],
    ["open", [issues[0], issues[3]]],
    ["resolved", [issues[1]]],
  ]);
});
test("priority starts with critical and ungrouped restores the original order", () => {
  assert.deepEqual(
    groups(issues, "priority").map(([name, items]) => [
      name,
      items.map((i) => i.key),
    ]),
    [
      ["critical", ["APP-4"]],
      ["high", ["APP-2", "APP-3"]],
      ["low", ["APP-1"]],
    ],
  );
  assert.deepEqual(groups(issues, "none"), [["", issues]]);
});
test("empty groups disappear without losing unfamiliar statuses", () => {
  assert.deepEqual(groups([], "status"), []);
  const extra = { status: "triage" };
  assert.deepEqual(groups([extra], "status"), [["triage", [extra]]]);
});
