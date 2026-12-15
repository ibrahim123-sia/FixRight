// Unit tests for the business's business rules and booking API. Run with:
//   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NorthwindDesk } from "../js/desk.js";
import { Api } from "../api/_desk-server.js";
import { Store } from "../api/_store.js";
import book from "../api/book.js";
import taken from "../api/taken.js";
import bookings, { maskName, maskPhone, maskAddress } from "../api/bookings.js";

const data = Api.loadData();
// Wednesday 2026-12-16, 09:00 in Chicago (15:00 UTC).
const NOW = new Date("2026-12-16T15:00:00Z");

/**
 * Run a handler with a fake request and capture its reply.
 */
async function call(handler, {method = "POST", body, headers = {}} = {}) {
  const req = {method, headers: {"x-forwarded-for": "203.0.113.9", ...headers}, body, socket: {}};
  const res = {
    headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(text) { this.text = text; },
  };
  await handler(req, res);
  return {status: res.statusCode, body: JSON.parse(res.text), headers: res.headers};
}

const GOOD = {
  slotId: "2026-12-17@11:00", serviceId: "cooling-repair", problem: "AC is not cooling", zip: "75202",
  name: "Jane Doe", phone: "(555) 010-1234", address: "12 Example Street", requestId: "req-aaaaaaaa-0001",
};

test("service area check accepts our ZIPs and refuses others", () => {
  assert.equal(NorthwindDesk.checkZip(data, "75202").ok, true);
  assert.equal(NorthwindDesk.checkZip(data, "90210").ok, false);
  assert.match(NorthwindDesk.checkZip(data, "90210").reason, /outside our service area/);
  assert.equal(NorthwindDesk.checkZip(data, "7520").ok, false);
  assert.equal(NorthwindDesk.checkZip(data, "abcde").ok, false);
});

test("quote returns the price list range for a matched service", () => {
  const q = NorthwindDesk.quote(data, {problem: "My AC is blowing warm air and the house is hot", zip: "75202"});
  assert.equal(q.can_help, true);
  assert.equal(q.service_id, "cooling-repair");
  const service = data.services.find((s) => s.id === "cooling-repair");
  assert.equal(q.price_min, service.priceMin);
  assert.equal(q.price_max, service.priceMax);
  assert.equal(q.currency, "USD");
});

test("quote says no outside the service area and for jobs we do not do", () => {
  const far = NorthwindDesk.quote(data, {problem: "leaking tap", zip: "10001"});
  assert.equal(far.can_help, false);
  assert.match(far.reason, /outside our service area/);
  assert.equal(far.price_min, null);
  const hvac = NorthwindDesk.quote(data, {problem: "my sink is leaking and the toilet is blocked", zip: "75202"});
  assert.equal(hvac.can_help, false);
  assert.match(hvac.reason, /heating/);
});

test("danger words add a safety alert and never promise a time", () => {
  for (const text of ["I smell gas in the kitchen", "the socket is sparking near the sink", "flooding near the electrical panel", "the pipe burst and water is near the outlet"]) {
    assert.ok(NorthwindDesk.safetyAlert(text), text);
  }
  assert.equal(NorthwindDesk.safetyAlert("dripping tap"), null);
  const q = NorthwindDesk.quote(data, {problem: "gas smell and a hissing sound", zip: "75202"});
  assert.match(q.safety_alert, /leave the area/);
  assert.match(q.safety_alert, /cannot promise an exact arrival time/);
});

test("free slots are two-hour windows from the calendar, honour the lead time and the day", () => {
  const all = NorthwindDesk.freeSlots(data, [], {}, NOW);
  assert.ok(all.slots.length > 0 && all.slots.length <= data.availability.maxResults);
  for (const slot of all.slots) {
    assert.match(slot.id, /^\d{4}-\d{2}-\d{2}@\d{2}:\d{2}$/);
    const hours = Number(slot.end.slice(0, 2)) - Number(slot.start.slice(0, 2));
    assert.equal(hours, 2);
  }
  // 09:00 now plus 3 hours lead: the 08:00 and 10:00 slots today are gone.
  assert.ok(!all.slots.some((s) => s.id === "2026-12-16@10:00"));
  const sat = NorthwindDesk.freeSlots(data, [], {preferredDay: "Saturday", timeOfDay: "morning"}, NOW);
  assert.ok(sat.slots.length > 0);
  assert.ok(sat.slots.every((s) => s.weekday === "Saturday" && Number(s.start.slice(0, 2)) < 12));
  assert.equal(NorthwindDesk.freeSlots(data, [], {preferredDay: "2027-03-01"}, NOW).slots.length, 0);
});

test("booked slots are not offered, and unclear days say so", () => {
  const first = NorthwindDesk.freeSlots(data, [], {}, NOW).slots[0];
  const after = NorthwindDesk.freeSlots(data, [first.id], {}, NOW);
  assert.ok(!after.slots.some((s) => s.id === first.id));
  const odd = NorthwindDesk.freeSlots(data, [], {preferredDay: "whenever you like, maybe"}, NOW);
  assert.match(odd.notes, /not understood/);
});

test("checkBooking refuses each bad field and changes nothing", () => {
  const cases = [
    [{slotId: "2026-12-17@03:00"}, "slotId"],      // Sunday: not offered
    [{slotId: "nonsense"}, "slotId"],
    [{serviceId: "roofing"}, "serviceId"],
    [{problem: "x"}, "problem"],
    [{zip: "90210"}, "zip"],
    [{name: "A"}, "name"],
    [{phone: "12345"}, "phone"],
    [{phone: "555-010-123a4"}, "phone"],
    [{address: "1"}, "address"],
  ];
  for (const [change, field] of cases) {
    const result = NorthwindDesk.checkBooking(data, [], {...GOOD, ...change}, true, NOW);
    assert.equal(result.ok, false, field);
    assert.equal(result.field, field);
  }
  assert.equal(NorthwindDesk.checkBooking(data, [], GOOD, true, NOW).ok, true);
  assert.equal(NorthwindDesk.checkBooking(data, ["2026-12-17@11:00"], GOOD, true, NOW).ok, false);
});

test("without contact checks, a request needs no name, phone or address", () => {
  const {name, phone, address, ...bare} = GOOD;
  assert.equal(NorthwindDesk.checkBooking(data, [], bare, false, NOW).ok, true);
  assert.equal(NorthwindDesk.checkBooking(data, [], bare, true, NOW).ok, false);
});

test("the booking summary holds no contact details", () => {
  const text = NorthwindDesk.summaryLines(data, GOOD).join("\n");
  assert.ok(!text.includes("Jane") && !text.includes("010-1234") && !text.includes("Example Street"));
  assert.match(text, /arrival window 11:00 to 13:00/);
});

test("the API fails closed with no storage on Vercel", async () => {
  process.env.VERCEL = "1";
  try {
    const result = await call(book, {body: GOOD});
    assert.equal(result.status, 503);
    assert.equal(result.body.ok, false);
    assert.equal((await call(taken, {method: "GET"})).status, 503);
  } finally {
    delete process.env.VERCEL;
  }
});

test("the API books once, refuses a taken slot, and repeats a request id safely", async () => {
  Store.resetMemory();
  // The API uses the real clock, so pick the first slot it would offer.
  const slot = NorthwindDesk.freeSlots(data, [], {}).slots[0];
  const body = {...GOOD, slotId: slot.id};
  const first = await call(book, {body});
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.match(first.body.bookingId, /^NW-[A-Z0-9]{6}$/);
  const repeat = await call(book, {body});
  assert.equal(repeat.status, 200);
  assert.equal(repeat.body.bookingId, first.body.bookingId);
  assert.equal(repeat.body.duplicate, true);
  const other = await call(book, {body: {...body, requestId: "req-bbbbbbbb-0002"}});
  assert.equal(other.status, 409);
  assert.equal(other.body.field, "slotId");
  const list = await call(taken, {method: "GET"});
  assert.deepEqual(list.body.taken, [slot.id]);
});

test("the API rejects unknown fields, bad JSON shape and missing request ids", async () => {
  Store.resetMemory();
  assert.equal((await call(book, {body: {...GOOD, admin: "yes"}})).status, 400);
  assert.equal((await call(book, {body: {...GOOD, requestId: ""}})).status, 400);
  assert.equal((await call(book, {body: [1]})).status, 400);
  assert.equal((await call(book, {method: "GET"})).status, 405);
});

test("the bookings list needs the PIN and masks private fields", async () => {
  Store.resetMemory();
  process.env.BOOKINGS_PIN = "4321";
  try {
    const slot = NorthwindDesk.freeSlots(data, [], {}).slots[1];
    await call(book, {body: {...GOOD, slotId: slot.id}});
    assert.equal((await call(bookings, {method: "GET", headers: {"x-demo-pin": "0000"}})).status, 401);
    assert.equal((await call(bookings, {method: "GET"})).status, 401);
    const ok = await call(bookings, {method: "GET", headers: {"x-demo-pin": "4321"}});
    assert.equal(ok.status, 200);
    const text = JSON.stringify(ok.body);
    assert.ok(!text.includes("Jane Doe") && !text.includes("010-1234") && !text.includes("Example Street"));
    assert.equal(ok.body.bookings[0].name, "Jane D.");
    assert.equal(ok.body.bookings[0].phone, "***-***-**34");
    assert.match(ok.body.bookings[0].address, /hidden/);
    delete process.env.BOOKINGS_PIN;
    assert.equal((await call(bookings, {method: "GET", headers: {"x-demo-pin": "4321"}})).status, 503);
  } finally {
    delete process.env.BOOKINGS_PIN;
  }
});

test("masks", () => {
  assert.equal(maskName("Jane Q Doe"), "Jane D.");
  assert.equal(maskName("Cher"), "Cher");
  assert.equal(maskPhone("(555) 010-1234"), "***-***-**34");
  assert.equal(maskAddress("75202"), "Address hidden, ZIP 75202");
});

test("the bridge shares reads to any site, but the booking write only to listed sites and takes no personal fields", async () => {
  // The bridge module imports the write window, which needs no DOM at load time.
  const {registerActions} = await import("../bridge/bridge-actions.js");
  const registered = [];
  registerActions({register: (definition) => registered.push(definition)});
  const byName = Object.fromEntries(registered.map((d) => [d.name, d]));
  assert.deepEqual(Object.keys(byName).sort(), ["get_free_slots", "get_price_range", "get_services", "request_booking"]);
  for (const name of ["get_services", "get_price_range", "get_free_slots"]) {
    assert.equal(byName[name].effect, "read");
    assert.deepEqual(byName[name].callerOrigins, ["*"]);
  }
  const write = byName.request_booking;
  assert.equal(write.effect, "irreversible");
  assert.ok(!write.callerOrigins.includes("*"));
  assert.ok(write.callerOrigins.every((o) => /^https?:\/\/[^/]+$/.test(o)));
  assert.deepEqual(Object.keys(write.inputSchema.properties).sort(), ["problem", "serviceId", "slotId", "zip"]);
  assert.equal(write.confirmsInWindow, true);
});

test("the published network file matches the manifest and has no secrets or local paths", () => {
  const manifest = JSON.parse(readFileSync(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  const network = readFileSync(new URL("../northwind_climate.network.json", import.meta.url), "utf8");
  assert.equal(manifest.networks[0].front_man, "northwind_desk");
  assert.equal(manifest.networks[0].hocon, "./northwind_climate.network.json");
  assert.doesNotMatch(network, /\$\{|include\s|[A-Z]:\\|sk-|gsk_|AIza/);
});
