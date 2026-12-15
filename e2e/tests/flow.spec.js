// The full happy path: triage, consent for each site of the trade, quote cards with slots,
// the review screen, the contractor's own booking window, and the booking appearing on
// that contractor's "Bookings received" page. It also records time and model calls.
import { test, expect } from "@playwright/test";
import { PIN, SITES } from "../env.js";

/**
 * Allow each consent dialog that appears, until quotes arrive.
 */
async function approveAll(page, minCards) {
  const deadline = Date.now() + 150000;
  let allowed = 0;
  while (Date.now() < deadline) {
    const dialog = page.locator("dialog.fx[open]");
    if (await dialog.count()) {
      await dialog.getByRole("button", {name: "Allow this site for this visit"}).click();
      allowed += 1;
    }
    if (await page.locator("#quote-list .quote").count() >= minCards && !(await dialog.count())) {
      return allowed;
    }
    await page.waitForTimeout(300);
  }
  throw new Error(`Timed out: ${await page.locator("#quote-list").innerText()}`);
}

test("AC problem: two heating sites are asked, compared, and one is booked", async ({page, context}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(SITES.fixright);
  await expect(page.locator("#assistant-status")).toContainText("Ready", {timeout: 30000});

  const started = Date.now();
  await page.getByRole("button", {name: "AC blowing warm air"}).click();
  const allowed = await approveAll(page, 2);
  const quotesAt = Date.now();
  expect(allowed).toBe(2);

  // Side-by-side cards, each from its own origin, each with a price and slots.
  const cards = page.locator("#quote-list .quote");
  await expect(cards).toHaveCount(2);
  const text = await cards.allInnerTexts();
  expect(text.join("\n")).toMatch(/CoolBreeze/);
  expect(text.join("\n")).toMatch(/Northwind/);
  for (const card of text) {
    expect(card).toMatch(/\$\d+ to \$\d+ USD/);
    expect(card).toMatch(/20\d\d-\d\d-\d\d, \d\d:\d\d to \d\d:\d\d/);
  }
  await expect(page.locator("#trace-list")).toContainText("model calls", {timeout: 60000});
  const summary = await page.locator("#trace-list li", {hasText: "model calls"}).last().innerText();
  console.log(`AC flow: quotes after ${((quotesAt - started) / 1000).toFixed(1)} s; ${summary.replace(/\n/g, " ")}`);

  // Private fields are shown as withheld, and no private data went into any request.
  const trace = await page.locator("#trace-list").innerText();
  expect(trace).toContain("withheld");
  expect(trace).not.toMatch(/Test Person|555-0100/);

  // Choose the first slot of the first card: the review screen shows the exact request.
  await cards.first().locator(".slots button").first().click();
  const review = page.locator("dialog.fx[open]");
  await expect(review).toContainText("Review before sending");
  await expect(review).toContainText("slot_id");
  await expect(review).toContainText("Your phone number: not sent by FixRight");
  await review.getByRole("button", {name: "Send booking request"}).click();

  // The contractor's own window collects the visitor's details.
  const open = page.getByRole("button", {name: "Open booking window"});
  await expect(open).toBeEnabled({timeout: 120000});
  const [popup] = await Promise.all([context.waitForEvent("page"), open.click()]);
  await popup.waitForLoadState();
  await expect(popup.getByRole("heading", {name: "Confirm your booking"})).toBeVisible({timeout: 30000});
  await popup.getByLabel("Full name").fill("Test Person");
  await popup.getByLabel("Phone number").fill("(214) 555-0100");
  await popup.getByLabel("Street address of the job").fill("1 Test Street");
  const popupHost = new URL(popup.url()).origin;
  await popup.getByRole("button", {name: "Book this visit"}).click();
  // The window closes itself once the booking is made.
  await popup.waitForEvent("close", {timeout: 60000}).catch(() => {});

  // FixRight shows the booking only because the contractor returned a valid id.
  await expect(page.locator("#booking-result .status.ok")).toContainText("Booking id:", {timeout: 90000});
  const bookingId = (await page.locator("#booking-result .status.ok").innerText()).match(/[A-Z]{2}-[A-Z0-9]{6}/)[0];
  await expect(page.locator("#booking-result")).not.toContainText("1 Test Street");
  await expect(page.locator("#booking-result")).not.toContainText("555-0100");
  console.log(`Booking flow done ${((Date.now() - started) / 1000).toFixed(1)} s after the question; id ${bookingId}`);

  // The booking arrives on the contractor's own "Bookings received" page, with details masked.
  const bookings = await context.newPage();
  await bookings.goto(`${popupHost}/bookings.html`);
  await bookings.getByLabel("Demo PIN").fill(PIN);
  await bookings.getByRole("button", {name: "Show bookings"}).click();
  const row = bookings.locator("article", {hasText: bookingId});
  await expect(row).toBeVisible();
  await expect(row).toContainText("Test P.");
  await expect(row).toContainText("***-***-**00");
  await expect(row).toContainText("Address hidden");
  await expect(row).not.toContainText("1 Test Street");
  expect(errors).toEqual([]);
});

test("a problem that needs one more detail asks one question and never leaves the quote list empty", async ({page}) => {
  await page.goto(SITES.fixright);
  await expect(page.locator("#assistant-status")).toContainText("Ready", {timeout: 30000});
  await page.locator("#ns-input").fill("Something is wrong at home, can someone help?");
  await page.locator("#ns-send").click();
  await expect(page.locator("#trace-list")).toContainText("The request finished", {timeout: 90000});
  await expect(page.locator("#quote-list")).not.toBeEmpty();
  await expect(page.locator("#quote-list")).not.toContainText("Asking the contractor sites");
});

test("a gas smell gets a safety reply and no contractor is contacted", async ({page}) => {
  await page.goto(SITES.fixright);
  await expect(page.locator("#assistant-status")).toContainText("Ready", {timeout: 30000});
  await page.locator("#ns-input").fill("I smell gas in my kitchen");
  await page.locator("#ns-send").click();
  await expect(page.locator("#trace-list")).toContainText("The request finished", {timeout: 90000});
  await expect(page.locator("#ns-msgs")).toContainText(/emergency|gas utility|leave/i);
  await expect(page.locator("dialog.fx[open]")).toHaveCount(0);
  await expect(page.locator("#trace-list")).not.toContainText("Reading the published agent files");
});
