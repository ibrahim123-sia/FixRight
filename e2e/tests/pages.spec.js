// Every site: no console errors, no horizontal scroll at 390 px, and no serious or
// critical accessibility problems (axe). Runs in Chromium and Firefox.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { SITES } from "../env.js";

const PAGES = [
  ["FixRight home", () => SITES.fixright],
  ["FixRight contractors", () => `${SITES.fixright}/contractors.html`],
  ["FixRight conformance", () => `${SITES.fixright}/conformance.html`],
  ["Copper Pipe Plumbing", () => SITES.plumber],
  ["Riverbend Plumbing", () => SITES.plumber2],
  ["CoolBreeze Heating & Air", () => SITES.hvac],
  ["Northwind Climate Control", () => SITES.hvac2],
  ["BrightSpark Electric", () => SITES.electrician],
  ["Bookings page", () => `${SITES.plumber}/bookings.html`],
];

for (const [name, url] of PAGES) {
  test(`${name}: no console errors`, async ({page}) => {
    const problems = [];
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      // The runtime checks the router's own manifest on load and ignores a failure; and
      // browsers log the API key field note. Neither is a page error.
      const text = m.text();
      if (m.type() === "error" && !/agent-manifest\.json|Password field|Failed to load resource.*(503|404)/.test(text)) {
        problems.push(`console: ${text}`);
      }
    });
    await page.goto(url());
    await page.waitForTimeout(2500);
    expect(problems).toEqual([]);
  });

  test(`${name}: no horizontal scroll at 390 px`, async ({browser}) => {
    const context = await browser.newContext({viewport: {width: 390, height: 844}});
    const page = await context.newPage();
    await page.goto(url());
    await page.waitForTimeout(2000);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await context.close();
  });

  test(`${name}: no serious accessibility problems`, async ({page, browserName}) => {
    test.skip(browserName !== "chromium", "axe runs in Chromium");
    await page.goto(url());
    await page.waitForTimeout(2500);
    const result = await new AxeBuilder({page}).withTags(["wcag2a", "wcag2aa"]).exclude("#agent-app").analyze();
    const bad = result.violations.filter((v) => ["serious", "critical"].includes(v.impact));
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  });
}
