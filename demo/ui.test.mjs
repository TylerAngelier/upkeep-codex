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
