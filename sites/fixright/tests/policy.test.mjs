// Unit tests for FixRight's caller-side rules: the privacy policy, link addresses, the
// private-context filter, answer reading, and the default router's limits and key handling.
// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Policy } from "../js/policy.js";
import { Prefs } from "../js/prefs.js";
import { RemoteRegistry } from "../runtime/remote.js";
import { consumeRemoteBudget, remoteIsInChain } from "../runtime/runner.js";
import { AgentNetwork, allowedDownstreamSly, filterSlyData, validateNetwork } from "../runtime/kernel.js";
import { parseHocon } from "../runtime/hocon.js";

const QUOTE = "QUOTE_REQUEST trade=plumbing; problem=Kitchen sink is blocked; zip=75202; day=Saturday; time=morning";

test("a well-formed quote request passes and lists only the named fields", () => {
  const check = Policy.check(QUOTE);
  assert.equal(check.ok, true);
  assert.deepEqual(check.shared.map((f) => f.name), ["trade", "problem", "zip", "day", "time"]);
  assert.ok(check.withheld.includes("Your phone number"));
});

test("a field that is not on the allow list is refused", () => {
  const check = Policy.check(`${QUOTE}; name=Jane Doe`);
  assert.equal(check.ok, false);
  assert.match(check.reason, /not allowed \(name\)/);
  assert.equal(Policy.check(`${QUOTE}; phone=2145550100`).ok, false);
});

test("private details inside allowed fields are refused", () => {
  const cases = [
    ["call me on 214 555 0100", /phone number/],
    ["email me at jane@example.com", /email address/],
    ["I live at 12 Example Street", /street address/],
    ["my key is gsk_abcdefgh12345678", /API key/],
  ];
  for (const [problem, pattern] of cases) {
    const check = Policy.check(`QUOTE_REQUEST trade=plumbing; problem=${problem}; zip=75202; day=any; time=any`);
    assert.equal(check.ok, false, problem);
    assert.match(check.reason, pattern);
  }
});

test("requests of any other form, or with bad values, are refused", () => {
  assert.equal(Policy.check("Hello, please quote me").ok, false);
  assert.equal(Policy.check(QUOTE.replace("zip=75202", "zip=7520")).ok, false);
  assert.equal(Policy.check(QUOTE.replace("plumbing", "roofing")).ok, false);
  assert.equal(Policy.check(QUOTE.replace("morning", "midnight")).ok, false);
  assert.equal(Policy.check("QUOTE_REQUEST trade=plumbing; zip=75202").ok, false);
});

test("a booking request carries only the slot, service, ZIP and problem", () => {
  const text = Policy.bookingText({slot_id: "2026-12-19@08:00", service_id: "ac-repair", zip: "75202", problem: "AC is not cooling"});
  const check = Policy.check(text);
  assert.equal(check.ok, true, check.reason);
  assert.deepEqual(check.shared.map((f) => f.name), ["slot_id", "service_id", "zip", "problem"]);
  assert.equal(Policy.check(`${text}; name=Jane Doe`).ok, false);
  assert.equal(Policy.check(text.replace("2026-12-19@08:00", "tomorrow")).ok, false);
});

test("private-context fields cross only when a rule names them", () => {
  const sly = {homeowner_name: "A", homeowner_phone: "B", home_address: "C", service_zip: "75202"};
  assert.deepEqual(Policy.filterPrivate(sly, ["service_zip"]), {service_zip: "75202"});
  assert.deepEqual(Policy.filterPrivate(sly, []), {});
  assert.deepEqual(Policy.filterPrivate(sly, undefined), {});
  // The runtime's own filter agrees on FixRight's published rule.
  const config = parseHocon(readFileSync(new URL("../fixright_concierge.hocon", import.meta.url), "utf8"));
  const front = config.tools.find((t) => t.name === "fixright_concierge");
  assert.deepEqual(filterSlyData(sly, allowedDownstreamSly(front)), {service_zip: "75202"});
  assert.deepEqual(filterSlyData(sly, null), {});
});

test("a quote answer is read strictly, and bad answers are reported as unusable", () => {
  const good = JSON.stringify({can_help: true, service: "Drain clearing", service_id: "drain-clearing", price_min: 110, price_max: 290, currency: "USD",
    slots: [{id: "2026-12-19@08:00", date: "2026-12-19", weekday: "Saturday", start: "08:00", end: "10:00"}, {id: "bad", start: "x"}], notes: "n"});
  const read = Policy.readQuote(`Here you go: ${good} Thanks`);
  assert.equal(read.ok, true);
  assert.equal(read.quote.slots.length, 1);
  assert.equal(read.quote.priceMax, 290);
  assert.equal(Policy.readQuote("no json here").ok, false);
  assert.equal(Policy.readQuote(JSON.stringify({can_help: true, service: "x"})).ok, false);
  const no = Policy.readQuote(JSON.stringify({can_help: false, notes: "outside area"}));
  assert.equal(no.ok, true);
  assert.equal(no.quote.canHelp, false);
  assert.equal(Policy.readQuote(JSON.stringify({can_help: true, service_id: "a-b", price_min: -5, price_max: 3})).ok, false);
});

test("a booking counts only with a valid booking id", () => {
  assert.equal(Policy.readBooking(JSON.stringify({booked: true, booking_id: "CB-7K3QX9", summary: ["x"]})).booked, true);
  assert.equal(Policy.readBooking(JSON.stringify({booked: true, booking_id: "nonsense"})).booked, false);
  assert.equal(Policy.readBooking(JSON.stringify({booked: true})).booked, false);
  assert.equal(Policy.readBooking(JSON.stringify({booked: false, booking_id: null, reason: "cancelled"})).reason, "cancelled");
  assert.equal(Policy.readBooking("The visitor said yes!").booked, false);
});

test("a contractor's text cannot smuggle markup into the page data", () => {
  const read = Policy.readQuote(JSON.stringify({can_help: true, service: "<img src=x onerror=alert(1)>", service_id: "a-b", price_min: 1, price_max: 2, notes: "ok"}));
  // Cards set text, never HTML, so the string stays inert; it is also length-limited.
  assert.equal(read.ok, true);
  assert.ok(read.quote.service.length <= 80);
});

test("link addresses: https only, the last segment is the network name", () => {
  assert.equal(Prefs.parseNetworkUrl("https://example.com/agents/plumb_net").ok, true);
  assert.equal(Prefs.parseNetworkUrl("https://example.com/agents/plumb_net/").name, "plumb_net");
  assert.equal(Prefs.parseNetworkUrl("http://example.com/net").ok, false);
  assert.equal(Prefs.parseNetworkUrl("http://127.0.0.1:8081/net").ok, true);
  assert.equal(Prefs.parseNetworkUrl("https://user:pw@example.com/net").ok, false);
  assert.equal(Prefs.parseNetworkUrl("https://example.com/net?key=abc").ok, false);
  assert.equal(Prefs.parseNetworkUrl("https://example.com/").ok, false);
  assert.equal(Prefs.parseNetworkUrl("not a url").ok, false);
});

test("a peer is the exact last path segment, never another network", () => {
  const peer = RemoteRegistry.peerOf("https://peer.example/agents/transit", "https://caller.example");
  assert.equal(peer.folder, "https://peer.example/agents");
  assert.equal(peer.name, "transit");
  assert.equal(RemoteRegistry.peerOf("https://peer.example/agents/transit2", "https://caller.example").name, "transit2");
});

test("limits: four sites per message, one call per site, and a deadline", () => {
  const composition = () => ({remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 4, maxCallsPerPeer: 1, deadline: Date.now() + 90000});
  const c = composition();
  for (let i = 1; i <= 4; i += 1) {
    assert.equal(consumeRemoteBudget(c, `https://s${i}.example::n`), null);
  }
  assert.match(consumeRemoteBudget(c, "https://s5.example::n"), /limit of 4/);
  const d = composition();
  assert.equal(consumeRemoteBudget(d, "https://a.example::n"), null);
  assert.match(consumeRemoteBudget(d, "https://a.example::n"), /already consulted/);
  assert.match(consumeRemoteBudget({...composition(), deadline: Date.now() - 1}, "https://z.example::n"), /deadline/);
});

test("cycles are found in the call chain", () => {
  const chain = ["https://site.example::desk_b"];
  assert.equal(remoteIsInChain("https://site.example/desk_b", "https://site.example", chain), true);
  assert.equal(remoteIsInChain("https://site.example/desk_c", "https://site.example", chain), false);
});

test("the published FixRight network is valid, has no link slot left unbound by links.json, and names its contractors", () => {
  const config = parseHocon(readFileSync(new URL("../fixright_concierge.hocon", import.meta.url), "utf8"));
  const links = JSON.parse(readFileSync(new URL("../links.json", import.meta.url), "utf8")).networks.fixright_concierge;
  const network = new AgentNetwork({...config, links}, "fixright_concierge");
  const validation = validateNetwork(network);
  assert.deepEqual(validation.errors, []);
  assert.deepEqual(Object.keys(links).sort(), ["electrician", "hvac", "hvac2", "plumber", "plumber2"]);
  for (const url of Object.values(links)) {
    assert.match(url, /^https:\/\//);
    assert.match(RemoteRegistry.peerOf(url, "https://x.example").name, /^[a-z_]+$/);
  }
  const manifest = JSON.parse(readFileSync(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  for (const url of Object.values(links)) {
    assert.ok(manifest.allowed_peers.includes(new URL(url).origin));
  }
  assert.equal(manifest.llm_router.publisher_funded, true);
  assert.notEqual(manifest.llm_router.base_url, manifest.llm_router.byok_router);
});

test("the front agent can send private context only under a named rule", () => {
  const config = parseHocon(readFileSync(new URL("../fixright_concierge.hocon", import.meta.url), "utf8"));
  const front = config.tools.find((t) => t.name === "fixright_concierge");
  assert.deepEqual(front.allow.to_downstream.sly_data, ["service_zip"]);
  assert.equal(front.allow.to_upstream, undefined);
});

// ---- the default router ----

/**
 * Run the router handler with a fake request and a stubbed upstream.
 */
async function route({body, headers = {}, upstream, env = {}, method = "POST"}) {
  const saved = {...process.env};
  Object.assign(process.env, {GROQ_API_KEY: "gsk_server_secret_value", GEMINI_API_KEY: "AIza_server_secret_value", ...env});
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({url: String(url), headers: init.headers, body: JSON.parse(init.body)});
    return upstream(calls.length);
  };
  try {
    const {default: handler} = await import(`../api/llm.js?${Math.random()}`);
    const req = {method, url: "/api/llm?route=chat", headers: {origin: "https://fixright-rho.vercel.app", "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 200)}`, ...headers}, body, socket: {}};
    const res = {headers: {}, chunks: [], setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, write(c) { this.chunks.push(Buffer.from(c)); }, end(t) { if (t) this.chunks.push(Buffer.from(t)); }};
    await handler(req, res);
    return {status: res.statusCode, headers: res.headers, text: Buffer.concat(res.chunks).toString(), calls};
  } finally {
    globalThis.fetch = originalFetch;
    process.env = saved;
  }
}

const OK = () => new Response('{"choices":[{"message":{"content":"ok"}}]}', {status: 200, headers: {"content-type": "application/json"}});

test("the router adds the server key, drops the browser's, fixes the model and caps the output", async () => {
  const out = await route({
    body: {model: "openai/gpt-oss-120b", messages: [{role: "user", content: "hi"}], max_tokens: 999999, evil_field: "x"},
    headers: {authorization: "Bearer user-supplied"},
    upstream: OK,
  });
  assert.equal(out.status, 200);
  const sent = out.calls[0];
  assert.match(sent.headers.authorization, /^Bearer AIza_server/);
  assert.ok(!JSON.stringify(sent).includes("user-supplied"));
  assert.ok(sent.body.max_tokens <= 1500);
  assert.equal(sent.body.evil_field, undefined);
  assert.notEqual(sent.body.model, "attacker-model");
});

test("the router never lets a page choose another model", async () => {
  const out = await route({body: {model: "gpt-5-expensive", messages: [{role: "user", content: "hi"}]}, upstream: OK});
  assert.equal(out.status, 400);
  assert.match(out.text, /serves only/);
  assert.equal(out.calls.length, 0);
});

test("the router refuses other websites and answers the preflight only for allowed ones", async () => {
  const bad = await route({body: {messages: [{role: "user", content: "hi"}]}, headers: {origin: "https://evil.example"}, upstream: OK});
  assert.equal(bad.status, 403);
  assert.equal(bad.headers["access-control-allow-origin"], undefined);
  assert.equal(bad.calls.length, 0);
  const pre = await route({method: "OPTIONS", headers: {origin: "https://fixright-hvac.vercel.app"}, upstream: OK});
  assert.equal(pre.status, 204);
  assert.equal(pre.headers["access-control-allow-origin"], "https://fixright-hvac.vercel.app");
});

test("the router falls back to the next provider on a rate limit, and reports when all fail", async () => {
  const out = await route({body: {messages: [{role: "user", content: "hi"}]}, upstream: (n) => n < 3 ? new Response("limit", {status: 429}) : OK()});
  assert.equal(out.status, 200);
  assert.equal(out.calls.length, 3);
  const none = await route({body: {messages: [{role: "user", content: "hi"}]}, upstream: () => new Response("limit", {status: 429})});
  assert.equal(none.status, 503);
  assert.match(none.text, /add your own key/);
  assert.equal(none.headers["content-type"], "text/plain; charset=utf-8");
  assert.ok(!none.text.includes("secret"));
});

test("the router limits each visitor per minute, with a plain message", async () => {
  const headers = {"x-forwarded-for": "198.51.100.77"};
  let last;
  for (let i = 0; i < 32; i += 1) {
    last = await route({body: {messages: [{role: "user", content: "hi"}]}, headers, upstream: OK});
  }
  assert.equal(last.status, 429);
  assert.match(last.text, /add your own key/);
});

test("the router rejects oversize and malformed requests before any provider call", async () => {
  const big = await route({body: {messages: Array.from({length: 200}, () => ({role: "user", content: "x"}))}, upstream: OK});
  assert.equal(big.status, 400);
  const none = await route({body: {nothing: true}, upstream: OK});
  assert.equal(none.status, 400);
  assert.equal(big.calls.length + none.calls.length, 0);
});

test("tool calls from earlier steps are made acceptable to whichever provider answers next", async () => {
  const history = [
    {role: "user", content: "hi"},
    {role: "assistant", content: null, tool_calls: [{id: "c1", type: "function", function: {name: "x", arguments: "{}"}, extra_content: {google: {thought_signature: "other-model"}}}]},
    {role: "tool", tool_call_id: "c1", content: "{}"},
  ];
  const gemini = await route({body: {messages: history}, upstream: OK});
  assert.equal(gemini.calls[0].body.messages[1].tool_calls[0].extra_content.google.thought_signature, "skip_thought_signature_validator");
  // Third provider in the chain is Groq: no extra_content there.
  const groq = await route({body: {messages: history}, upstream: (n) => n < 3 ? new Response("x", {status: 429}) : OK()});
  assert.equal(groq.calls[2].body.messages[1].tool_calls[0].extra_content, undefined);
});
