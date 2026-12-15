// The four error cases from the spec, plus the other conformance checks, on the demo page.
import { test, expect } from "@playwright/test";
import { SITES } from "../env.js";

/**
 * Run one conformance card by its title and return its result text.
 */
async function run(page, title, {approve = false} = {}) {
  const card = page.locator("#checks article", {hasText: title});
  await card.getByRole("button", {name: "Run check"}).click();
  if (approve) {
    await page.locator("dialog.fx[open]").getByRole("button", {name: "Allow once"}).click();
  }
  await expect(card.locator(".status").first()).not.toContainText("Running", {timeout: 60000});
  return card;
}

test.beforeEach(async ({page}) => {
  await page.goto(`${SITES.fixright}/conformance.html`);
  await expect(page.locator("#boot")).toContainText("Runtime ready", {timeout: 30000});
});

test("invalid network is stopped with a visible error", async ({page}) => {
  const card = await run(page, "6. Error: invalid network");
  await expect(card).toContainText("PASS");
  await expect(card).toContainText("failed validation");
});

test("composition cycle is stopped with a visible error", async ({page}) => {
  const card = await run(page, "7. Error: composition cycle");
  await expect(card).toContainText("PASS");
  await expect(card).toContainText("composition cycle detected");
});

test("over-budget request is stopped with a visible error", async ({page}) => {
  const card = await run(page, "8. Error: over-budget request");
  await expect(card).toContainText("PASS");
  await expect(card).toContainText("the per-query limit of 4 third-party calls was reached");
});

test("denied origin is stopped with a visible error, and a phone number is blocked", async ({page}) => {
  const card = await run(page, "9. Error: denied origin");
  await expect(card).toContainText("PASS");
  await expect(card).toContainText("not in fixright_concierge's allowed_peers");
  await expect(card).toContainText("blocked list");
  await expect(card).toContainText("contains a phone number");
});

test("a second origin loads after approval, the key and private fields never reach it, and private context stays home", async ({page}) => {
  const peer = await run(page, "3. Load a named network", {approve: true});
  await expect(peer).toContainText("PASS");
  await expect(peer).toContainText("Router actually used for the peer");
  await expect(peer).toContainText("returned");
  const key = await run(page, "4. Your key is never sent");
  await expect(key).toContainText("PASS");
  const priv = await run(page, "5. Private context");
  await expect(priv).toContainText("PASS");
  await expect(priv).toContainText("service_zip");
  const audit = await page.locator("#audit").innerText();
  expect(audit).not.toContain("YES");
});

test("the two-agent network and the default router checks pass", async ({page}) => {
  await expect(await run(page, "1. A two-agent network")).toContainText("PASS");
  await expect(await run(page, "2. Default router")).toContainText("PASS");
});
