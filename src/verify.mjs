import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const cwd = resolve(process.argv[2] || "plugins/upkeep-lab");
const conf = JSON.parse(readFileSync(resolve(cwd, ".mcp.json"))).mcpServers[
  "upkeep-lab"
];
const client = new Client({ name: "upkeep-verifier", version: "1" });
await client.connect(new StdioClientTransport({ ...conf, cwd }));
try {
  const { tools } = await client.listTools();
  const mention =
    client.getServerCapabilities().extensions["openai/mentions"].searchTool;
  assert.deepEqual(
    tools.map((t) => t.name).sort(),
    [
      mention,
      "upkeep_issues",
      "upkeep_issues_panel",
      "upkeep_browse",
      "upkeep_ticket_details",
      "upkeep_catalogs",
      "upkeep_preferences",
      "upkeep_save_preferences",
      "upkeep_investigations",
      "upkeep_list_issues",
      "upkeep_get_issue",
      "upkeep_get_workflow",
      "upkeep_projects",
      "upkeep_link_issue",
      "upkeep_draft",
      "upkeep_open",
    ].sort(),
  );
  assert.ok(
    tools
      .filter(
        (t) =>
          ![
            mention,
            "upkeep_save_preferences",
            "upkeep_link_issue",
            "upkeep_draft",
            "upkeep_open",
          ].includes(t.name),
      )
      .every((t) => t.annotations.readOnlyHint),
  );
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, r.isError ? r.content[0].text : "");
    return r.structuredContent;
  };
  const { workflow } = await call("upkeep_get_workflow", { key: "DEMO-17" });
  assert.ok(workflow.trim() && !workflow.includes("{{key}}"));
  for (const name of ["upkeep_issues", "upkeep_issues_panel"]) {
    const tool = tools.find((t) => t.name === name);
    assert.deepEqual(tool._meta.ui.visibility, ["app"]);
    const page = await client.readResource({ uri: tool._meta.ui.resourceUri });
    assert.deepEqual(page.contents[0]._meta.ui.permissions, {
      clipboardWrite: {},
    });
    assert.match(page.contents[0].text, /Upkeep · Issues/);
    assert.match(page.contents[0].text, /Start in Codex/);
    assert.ok(
      page.contents[0].text.includes(
        'data-surface="' +
          (name === "upkeep_issues_panel" ? "thread" : "global") +
          '"',
      ),
    );
    assert.match(page.contents[0].text, /Link to this thread/);
    const data = await call(name);
    assert.ok(data.issues, data.error);
    console.log(name, data.total, "tickets");
  }
  for (const name of [
    "upkeep_projects",
    "upkeep_draft",
    "upkeep_open",
    "upkeep_ticket_details",
    "upkeep_catalogs",
    "upkeep_preferences",
    "upkeep_save_preferences",
    "upkeep_investigations",
  ]) {
    assert.deepEqual(tools.find((t) => t.name === name)._meta.ui.visibility, [
      "app",
    ]);
  }
  const { repositories } = await call("upkeep_projects");
  console.log(repositories.length, "local Codex repositories");
  assert.equal(
    tools.find((t) => t.name === "upkeep_link_issue").annotations.readOnlyHint,
    false,
  );
  assert.ok(!tools.find((t) => t.name === "upkeep_link_issue")._meta?.ui);
  const noThread = await client.callTool({
    name: "upkeep_link_issue",
    arguments: { key: "TEST-1" },
  });
  assert.equal(noThread.isError, true);
  const catalogs = await call("upkeep_catalogs");
  assert.deepEqual(catalogs.missing, []);
  assert.ok(Array.isArray((await call("upkeep_preferences")).views));
  const sorted = await call("upkeep_browse", {
    where: { priorities: ["high", "critical"] },
    sort: { field: "title", direction: "asc" },
  });
  assert.ok(
    sorted.issues.every((i) => ["high", "critical"].includes(i.priority)),
  );
  console.log("Catalogs, preferences and sorted priority filter verified");
  const active = await call("upkeep_browse", { scope: "active" });
  assert.ok(
    active.issues.every((t) => !["resolved", "cancelled"].includes(t.status)),
  );
  console.log(active.total, "active");
  const list = await call("upkeep_list_issues", { limit: 1 });
  if (list.total) {
    const { key, uri } = list.issues[0];
    assert.ok(!("description" in list.issues[0]));
    const item = await call("upkeep_get_issue", { key });
    assert.equal(item.key, key);
    if (process.env.VERIFY_INVESTIGATIONS === "1")
      assert.ok(
        Array.isArray((await call("upkeep_investigations", { key })).items),
      );
    const details = await call("upkeep_ticket_details", { key });
    assert.equal(details.key, key);
    for (const name of ["comments", "activity", "links", "children"])
      assert.ok(Array.isArray(details[name].items));
    const refs = await call(mention, {
      query: key.toLowerCase().replace("-", ""),
    });
    assert.ok(refs.items.some((i) => i.uri === uri));
    const resource = await client.readResource({ uri });
    assert.equal(resource.contents[0].mimeType, "text/markdown");
    assert.ok(
      resource.contents[0].text.startsWith("# " + key + " · " + item.title),
    );
    console.log("Search, detail, mention and resource read verified");
  }
} finally {
  await client.close();
}
