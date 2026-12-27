import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

async function setup(t, width, theme = "dark", thread = false) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width, height: 690 },
    colorScheme: theme,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:/, (route) => {
    errors.push("unexpected network request");
    return route.abort();
  });
  page.setDefaultTimeout(4000);
  await page.goto(
    new URL("./index.html" + (thread ? "?thread" : ""), import.meta.url).href,
  );
  const f = page.frameLocator("iframe");
  const q = (selector) => f.locator(selector);
  const button = (name) => f.getByRole("button", { name, exact: true });
  await q(".row").first().waitFor();
  t.after(() => assert.deepEqual(errors, []));
  return { page, q, button };
}
test("browse groups, navigate in display order, read checklists and find linked threads", async (t) => {
  const { q, page, button } = await setup(t, 1160);
  assert.equal(await q(".row").count(), 15);
  assert.equal(await q(".task").count(), 3);
  assert.equal(await q(".task.done").count(), 1);
  await q('[data-group="in_progress"]').click();
  assert.equal(await q("#issueKey").innerText(), "APP-141");
  await page.keyboard.press("ArrowDown");
  assert.equal(await q("#issueKey").innerText(), "APP-140");
  await q("#group").selectOption("priority");
  assert.equal(await q(".row").first().getAttribute("data-key"), "APP-133");
  await q("#group").selectOption("none");
  await q("#close").click();
  assert.equal(await q("#aside").isVisible(), false);
  await q('[data-key="APP-139"]').click();
  await button("Open thread ↗").waitFor();
  await q("#after").click();
  assert.equal(await q("#issueKey").innerText(), "APP-136");
  await q('[data-scope="closed"]').click();
  await q("#rows:not([aria-busy])").waitFor();
  assert.equal(await q(".row").count(), 4);
  await q('[data-scope="all"]').click();
  await q("#rows:not([aria-busy])").waitFor();
  await page.keyboard.press("/");
  await q("#query").pressSequentially("app142");
  await q("#rows:not([aria-busy])").waitFor();
  assert.equal(await q(".row").count(), 1);
  assert.equal(await q("#issueKey").innerText(), "APP-142");
  await q("#query").fill("nonexistent");
  await button("Clear search").click();
  await q(".row").first().waitFor();
  assert.equal(await q(".row").count(), 15);
});
test("compact thread tab supports discussion, back, linking and draft selection", async (t) => {
  const { q, button, page } = await setup(t, 365, "light", true);
  assert.equal(await q("#aside").isVisible(), false);
  await q(".row").first().click();
  await button("Start in Codex").click();
  await q(".workflow summary").click();
  assert.match(await q(".workflow pre").innerText(), /Work on APP-142/);
  await button("Discuss in this thread").click();
  await page.locator("dialog").waitFor();
  assert.match(
    await page.locator("dialog pre").innerText(),
    /Keep this discussion read-only/,
  );
  await page.locator("dialog button").click();
  await button("Start in Codex").click();
  await button("New project chat ↗").click();
  await q(".launch select:enabled").selectOption("demo");
  await button("Open draft ↗").click();
  await page.locator("dialog button").click();
  await button("Link to this thread").click();
  await q(".workspace").waitFor();
  await button("Back to issues").click();
  assert.ok(await q(".row").first().isVisible());
});
test("hostile descriptions stay inert, long content fits and draft contains its context", async (t) => {
  const { q, button, page } = await setup(t, 1050);
  await page.evaluate(() => {
    const item = tickets[0];
    item.description =
      '**Check**\n\n<img src="https://example.invalid/pixel" onerror="alert(1)">\n\n[mock](javascript:alert(1))\n\n' +
      "verylong".repeat(90);
  });
  await q("#refresh").click();
  await q(".prose strong").waitFor();
  assert.equal(await q(".prose img, .prose a, .prose script").count(), 0);
  for (const width of [1160, 780, 660, 420, 320]) {
    await page.setViewportSize({ width, height: 690 });
    if (width <= 760) await q(".row").first().click();
    assert.ok(
      await q("body").evaluate((node) =>
        [
          node,
          ...node.querySelectorAll("#aside,#detail,header,nav,#rows"),
        ].every((n) => n.scrollWidth <= n.clientWidth + 1),
      ),
    );
    if (width <= 760) await q("#back").click();
  }
  await q(".row").first().click();
  await button("Start in Codex").click();
  await button("Draft beside issues").click();
  await page.locator("dialog").waitFor();
  assert.match(
    await page.locator("dialog pre").innerText(),
    /Custom instructions:[\s\S]*upkeep_link_issue[\s\S]*Check/,
  );
});

test("resize with drag and keyboard, restore on reload, double-click to reset", async (t) => {
  const { q, page } = await setup(t, 1180);
  const divider = q("#divider"),
    width = async () => Math.round((await q("#aside").boundingBox()).width);
  const box = await divider.boundingBox(),
    start = await width();
  await page.mouse.move(box.x + 5, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x - 115, box.y + 40, { steps: 6 });
  await page.mouse.up();
  assert.equal(await width(), start + 120);
  await divider.press("ArrowRight");
  assert.equal(await width(), start + 104);
  await page.reload();
  await q(".row").first().waitFor();
  assert.equal(await width(), start + 104);
  await divider.press("End");
  assert.equal(await width(), 840);
  await divider.dblclick();
  assert.equal(await width(), start);
  await page.setViewportSize({ width: 400, height: 660 });
  assert.equal(await divider.isVisible(), false);
});

test("read discussions, events and fields, follow links and return", async (t) => {
  const { page, q } = await setup(t, 1130);
  await q(".related").first().waitFor();
  assert.equal(await q(".related").count(), 3);
  await q(".extra summary").click();
  assert.match(await q(".extra").innerText(), /Desktop app/);
  const tab = (name) => q(".detail-tabs button").filter({ hasText: name });
  await tab("Comments").click();
  assert.equal(await q(".event").count(), 10);
  await q(".load-more").click();
  await q(".event").nth(12).waitFor();
  await q(".external").first().click();
  await page.locator("dialog").waitFor();
  assert.match(await page.locator("dialog pre").innerText(), /example.org/);
  await page.locator("dialog button").click();
  await tab("Activity").click();
  await q(".diff summary").click();
  assert.match(await q(".diff").innerText(), /high/);
  await tab("Overview").click();
  await q(".related").first().click();
  await q("#issueKey").filter({ hasText: "APP-136" }).waitFor();
  await q(".return-link").click();
  await q("#issueKey").filter({ hasText: "APP-142" }).waitFor();
  assert.equal(await q(".row").count(), 15);
});

test("compact viewer preserves the tab on refresh and restores a filtered list after following a link", async (t) => {
  const { q } = await setup(t, 360, "light", true);
  await q("#query").fill("APP-142");
  await q("#count").filter({ hasText: /^1$/ }).waitFor();
  await q(".row").first().click();
  await q(".related").first().waitFor();
  await q(".detail-tabs button").nth(1).click();
  await q("#refresh").click();
  await q(".event").first().waitFor();
  await q(".detail-tabs button").first().click();
  await q(".related").first().click();
  await q("#issueKey").filter({ hasText: "APP-136" }).waitFor();
  await q(".return-link").click();
  await q("#issueKey").filter({ hasText: "APP-142" }).waitFor();
  await q("#back").click();
  assert.equal(await q("#query").inputValue(), "APP-142");
  assert.equal(await q(".row").count(), 1);
});

test("filter across groups, sort, select columns and recover the view and favorites on reload", async (t) => {
  const { q, page, button } = await setup(t, 1180);
  const settle = () => q("#rows:not([aria-busy])").waitFor();
  const choose = async (text) =>
    q("#menu label").filter({ hasText: text }).click();
  await q("#star:enabled").click();
  await q('#star[aria-pressed="true"]').waitFor();
  await q("#filters").click();
  await q("#menu summary").filter({ hasText: "Priority" }).click();
  await choose("High");
  await settle();
  assert.equal(await q(".row").count(), 4);
  await q("#menu summary").filter({ hasText: "Project" }).click();
  await choose("Desktop");
  await settle();
  assert.ok((await q(".row").count()) > 0);
  await page.keyboard.press("Escape");
  await q("#group").selectOption("none");
  await q("#display").click();
  await q('#menu select[aria-label="Sort by"]').selectOption("number");
  await q('#menu select[aria-label="Direction"]').selectOption("asc");
  await choose("Type");
  await settle();
  await q(".row .column.type").first().waitFor();
  const keys = await q(".row").evaluateAll((nodes) =>
    nodes.map((n) => n.dataset.key),
  );
  assert.deepEqual(keys, [...keys].sort());
  await page.keyboard.press("Escape");
  await q("#views").click();
  await q("#menu input").fill("Focus");
  await button("Save").click();
  await button("Focus").waitFor();
  await page.reload();
  await q(".row .column.type").first().waitFor();
  await q("#views").click();
  await button("Focus").click();
  await settle();
  assert.deepEqual(
    await q(".row").evaluateAll((nodes) => nodes.map((n) => n.dataset.key)),
    keys,
  );
  assert.equal(await q("#group").inputValue(), "none");
  await q("#views").click();
  await q(".saved button").filter({ hasText: "APP-142" }).click();
  await settle();
  assert.equal(await q("#query").inputValue(), "APP-142");
  await q(".return-link").click();
  await settle();
  assert.equal(await q("#chips .chip").count(), 3);
  await button("Clear filters").click();
  await settle();
  assert.equal(await q(".row").count(), 15);
});
test("investigation evidence stays plain text, stale reports and failures are distinct from empty history", async (t) => {
  const { page, q } = await setup(t, 350, "light", true);
  await page.evaluate(() => {
    const orig = run;
    window.run = (arg) => {
      const v = orig(arg);
      if (arg.name === "upkeep_investigations" && v.items.length)
        v.items[0].report.evidence = "<img src='https://example.invalid/bad'>";
      return v;
    };
  });
  await q(".row").first().click();
  await q(".detail-tabs button").last().click();
  await q(".report").waitFor();
  assert.match(
    await q(".report").innerText(),
    /Needs review[\s\S]*<img[\s\S]*Reviewed the restart test/,
  );
  assert.equal(await q(".report img").count(), 0);
  await q("#after").click();
  await q(".detail-tabs button").last().click();
  await q(".reports .nothing").waitFor();
  await page.evaluate(() => {
    const orig = run;
    window.run = (arg) =>
      arg.name === "upkeep_investigations" ? undefined : orig(arg);
  });
  await q("#before").click();
  await q(".detail-tabs button").last().click();
  await q(".reports .load-more").waitFor();
  assert.match(await q(".reports").innerText(), /Reports unavailable/);
  await q(".detail-tabs button").first().click();
  await q(".related").first().waitFor();
});
