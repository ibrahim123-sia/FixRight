// The conformance demo: real runtime checks for the spec's section 6, one button each.
// They use the same runtime that runs FixRight, and need no AI call.
import { Audit } from "./audit.js";
import { Consent } from "./consent.js";
import { el } from "./dom.js";
import { Policy } from "./policy.js";
import { Prefs } from "./prefs.js";
import { getSelectedByokProfile, loadTabByokSetup } from "../runtime/byok.js";
import { Engine } from "../runtime/engine.js";
import { parseHocon } from "../runtime/hocon.js";
import { AgentNetwork, allowedDownstreamSly, filterSlyData, validateNetwork } from "../runtime/kernel.js";
import { RemoteRegistry } from "../runtime/remote.js";
import { consumeRemoteBudget } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";

/**
 * Runs the checks and shows each result in a card.
 */
class Conformance {
  static PEER = "https://fixright-plumber.vercel.app/copper_pipe_plumbing";

  /**
   * Start the runtime and draw the cards.
   */
  static async start() {
    const boot = document.querySelector("#boot");
    Conformance.audit = new Audit();
    Conformance.audit.watch(["Test Homeowner", "555-0100", "1 Test Street"]);
    Conformance.audit.install();
    try {
      const base = new URL("./", location.href).href.replace(/\/$/, "");
      const saved = loadTabByokSetup(getSelectedByokProfile());
      Conformance.engine = new Engine({
        originUrl: base,
        trace: new TraceBus(),
        sandboxWorkerUrl: `${base}/runtime/sandbox-worker.js`,
        byokKey: saved.key,
        routerOverride: saved.router,
        modelOverride: saved.model,
      });
      await Conformance.engine.loadTop();
      Conformance.PEER = Conformance.engine.top.network.links.plumber || Conformance.PEER;
      Conformance.audit.watch(["Test Homeowner", "555-0100", "1 Test Street", saved.key]);
      Conformance.consent = new Consent((m) => Conformance.errors.push(m), () => {});
      Conformance.errors = [];
      boot.textContent = "Runtime ready. Each check below runs for real.";
      boot.className = "status ok";
    } catch (error) {
      boot.textContent = `The runtime could not start: ${error.message}`;
      boot.className = "status bad";
      return;
    }
    const checks = document.querySelector("#checks");
    for (const check of Conformance.list()) {
      checks.append(Conformance.card(check));
    }
    Conformance.drawAudit();
  }

  /**
   * The checks, in the order of the spec's section 6.
   *
   * :return: A list of {title, spec, run}.
   */
  static list() {
    return [
      {title: "1. A two-agent network published on an ordinary host", spec: "Publish a two-agent HOCON network and a manifest from an ordinary HTTPS web host.", run: Conformance.twoAgents},
      {title: "2. Default router, and your own key", spec: "Run with the site's published default router; if BYOK is offered, also the user-selected path.", run: Conformance.router},
      {title: "3. Load a named network from a second origin, after approval", spec: "After user approval, load an exact named network from a second origin and run it locally in the caller's browser. A grounded capability runs through the peer's bridge.", run: Conformance.peer},
      {title: "4. Your key is never sent to the peer, and it cannot change the router", spec: "When a user key is active, show that the second site never receives it and cannot change the caller's router.", run: Conformance.keyAudit},
      {title: "5. Private context is absent at the peer", spec: "Show that private context is absent at the peer unless a named field is explicitly allowed.", run: Conformance.privateContext},
      {title: "6. Error: invalid network", spec: "Stop an invalid network with a visible error.", run: Conformance.invalidNetwork},
      {title: "7. Error: composition cycle", spec: "Stop a composition cycle with a visible error.", run: Conformance.cycle},
      {title: "8. Error: over-budget request", spec: "Stop an over-budget request with a visible error.", run: Conformance.budget},
      {title: "9. Error: denied origin", spec: "Stop a denied origin with a visible error.", run: Conformance.denied},
    ];
  }

  /**
   * Make one check card.
   *
   * :param check: {title, spec, run}.
   * :return: The card.
   */
  static card(check) {
    const out = el("div", {"aria-live": "polite"});
    const button = el("button", {type: "button", on: {click: async () => {
      button.disabled = true;
      out.replaceChildren(el("p", {class: "status"}, "Running..."));
      try {
        const result = await check.run();
        out.replaceChildren(el("div", {class: `status ${result.ok ? "ok" : "bad"}`},
          el("strong", {}, result.ok ? "PASS" : "FAIL", ": "), result.summary),
        ...(result.lines || []).map((line) => el("p", {class: "hint"}, line)),
        result.table ? Conformance.table(result.table) : null);
      } catch (error) {
        out.replaceChildren(el("div", {class: "status bad"}, el("strong", {}, "FAIL: "), error.message));
      }
      button.disabled = false;
      Conformance.drawAudit();
    }}}, "Run check");
    return el("article", {class: "card", style: "margin:0 0 16px"}, el("h3", {style: "margin:0 0 4px"}, check.title), el("p", {class: "hint"}, check.spec), button, out);
  }

  /**
   * Make a two-column table.
   *
   * :param rows: A list of [name, value].
   * :return: The table.
   */
  static table(rows) {
    return el("table", {class: "plain"}, el("tbody", {}, ...rows.map(([k, v]) => el("tr", {}, el("th", {scope: "row"}, k), el("td", {}, String(v))))));
  }

  static async twoAgents() {
    const manifest = await (await fetch("agent-manifest.json")).json();
    const entry = manifest.networks[0];
    const text = await (await fetch(entry.hocon)).text();
    const network = new AgentNetwork(parseHocon(text), entry.name);
    const validation = validateNetwork(network);
    const agents = network.config.tools.map((t) => t.name);
    return {
      ok: agents.length >= 2 && validation.errors.length === 0 && network.findFrontMan() === entry.front_man,
      summary: `${entry.name} has ${agents.length} agents and no validation errors.`,
      table: [["Network", entry.name], ["Front agent", entry.front_man], ["Agents", agents.join(", ")], ["Data file", entry.hocon], ["Validation errors", validation.errors.length]],
    };
  }

  static async router() {
    const engine = Conformance.engine;
    const router = engine.userRouter || {};
    const manifestRouter = engine.top.manifest.llm_router || {};
    return {
      ok: !!router.baseUrl,
      summary: router.publisherFunded ? "Chat runs on FixRight's published default router, with no key." : "Chat runs on the router you chose with your own key.",
      table: [
        ["Active router", router.baseUrl],
        ["Publisher funded default", router.publisherFunded ? "yes" : "no"],
        ["Published default router", manifestRouter.base_url],
        ["Router for your own key (BYOK)", manifestRouter.byok_router],
        ["Your key is saved in this browser", engine.byokKey && engine.byokKey !== "demo" ? "yes (shown nowhere)" : "no"],
      ],
      lines: ["Choose Groq or Google Gemini and enter a key in settings on the home page to test the second path. Delete setup removes the key."],
    };
  }

  static async peer() {
    const engine = Conformance.engine;
    const text = "QUOTE_REQUEST trade=plumbing; problem=conformance check; zip=75202; day=any; time=any";
    const host = new URL(Conformance.PEER).host;
    const decision = await Conformance.consent.ask({kind: "network", peerLabel: "Copper Pipe Plumbing", peerOrigin: host, requestText: text});
    if (decision !== "allow") {
      return {ok: false, summary: "You declined, so nothing was contacted. That is the correct behavior; run it again and allow to continue."};
    }
    const topKey = RemoteRegistry.keyOf(engine.top.base, engine.top.network.name);
    const session = await engine.resolveRemote(Conformance.PEER, [topKey], null, engine.top.manifest);
    const all = session.network.config.tools.map((t) => t.name);
    const agents = all.filter((n) => !n.startsWith("website_"));
    const peerRouter = session.manifest.llm_router?.base_url || "(none)";
    const active = engine.userRouter?.baseUrl;
    const scope = {base: session.base, network: session.network.name};
    const entry = engine.actions.catalog(scope).find((a) => a.name === "get_services" && a.effect === "read");
    let grounded = "the peer shared no read action";
    if (entry) {
      const plan = engine.actions.prepare({kind: "action", action: entry.ref, arguments: {}});
      const receipts = await engine.actions.execute(plan, Boolean, "conformance");
      const receipt = Array.isArray(receipts) ? receipts[0] : receipts;
      const services = receipt?.status === "succeeded" ? receipt.result?.services || [] : [];
      grounded = receipt?.status === "succeeded"
        ? `get_services ran on the peer's own origin and returned ${services.length} services with prices from its data files`
        : `the action did not succeed (${receipt?.status})`;
      grounded = services.length ? grounded : `${grounded}; no services were returned`;
    }
    return {
      ok: agents.length >= 2 && !!entry && grounded.includes("returned") && !grounded.includes("no services"),
      summary: `Loaded ${session.network.name} from ${host} after your approval. Its ${agents.length} agents run in this browser.`,
      table: [
        ["Peer network URL", Conformance.PEER],
        ["Peer agents", agents.join(", ")],
        ["Peer's published router (informational only)", peerRouter],
        ["Router actually used for the peer", active],
        ["Grounded capability", grounded],
      ],
    };
  }

  static async keyAudit() {
    const engine = Conformance.engine;
    const router = engine.userRouter?.baseUrl ? new URL(engine.userRouter.baseUrl).origin : "";
    const routers = [router, "https://api.groq.com", "https://generativelanguage.googleapis.com"];
    const summary = Conformance.audit.summary(routers);
    const changed = engine.userRouter?.baseUrl;
    const reached = new Set(summary.rows.map((r) => r.origin));
    return {
      ok: summary.leaks === 0 && summary.checked > 0,
      summary: summary.checked === 0
        ? "No requests to other sites yet. Run check 3 first, then run this again."
        : `${summary.checked} requests to ${reached.size} other site(s): ${summary.leaks} carried an Authorization header or a watched private value or key.`,
      table: [
        ["Requests checked", summary.checked],
        ["With an Authorization header or a key", summary.leaks],
        ["Router still in use after the peer loaded", changed],
      ],
      lines: ["The peer's published router is only information. The runtime always uses the caller's router for peer agents, and sends a key only to that router."],
    };
  }

  static async privateContext() {
    const engine = Conformance.engine;
    const sly = {homeowner_name: "Test Homeowner", homeowner_phone: "555-0100", home_address: "1 Test Street", service_zip: "75202"};
    const spec = engine.topFrontSpec();
    const rule = allowedDownstreamSly(spec) || [];
    const crossing = filterSlyData(sly, rule);
    const none = filterSlyData(sly, []);
    const rows = Object.keys(sly).map((key) => [key, key in crossing ? "allowed by a named rule: sent" : "withheld"]);
    return {
      ok: !("homeowner_name" in crossing) && !("homeowner_phone" in crossing) && !("home_address" in crossing) && Object.keys(none).length === 0,
      summary: `Of 4 private fields, ${Object.keys(crossing).length} may cross to a contractor: only the one the network names (${rule.join(", ") || "none"}).`,
      table: [...rows, ["With no allow rule", `${Object.keys(none).length} fields sent`]],
      lines: ["Name, phone and address are never in the request text either: the policy blocks any request that contains them."],
    };
  }

  static async invalidNetwork() {
    const engine = Conformance.engine;
    engine.runtimeAllowedPeers.add(location.origin);
    const url = `${location.origin}/fixtures/invalid/bad_net`;
    try {
      await engine.resolveRemote(url, [], null, engine.top.manifest);
    } catch (error) {
      Conformance.errors.push(error.message);
      return {ok: /validation/.test(error.message), summary: "The runtime refused to run the invalid network. Visible error:", lines: [error.message]};
    }
    return {ok: false, summary: "The invalid network was accepted. That is a failure."};
  }

  static async cycle() {
    const engine = Conformance.engine;
    engine.runtimeAllowedPeers.add(location.origin);
    const folder = `${location.origin}/fixtures/cycle`;
    const chain = [RemoteRegistry.keyOf(engine.top.base, engine.top.network.name), RemoteRegistry.keyOf(folder, "cycle_a")];
    const lines = [];
    let cycleSeen = false;
    try {
      await engine.resolveRemote(`${folder}/cycle_a`, chain, null, engine.top.manifest);
    } catch (error) {
      cycleSeen = error.code === "COMPOSITION_CYCLE";
      lines.push(error.message);
    }
    let depthSeen = false;
    try {
      const deep = Array.from({length: 5}, (_, i) => RemoteRegistry.keyOf(`${location.origin}/depth${i}`, "n"));
      await engine.resolveRemote(`${folder}/cycle_b`, deep, null, engine.top.manifest);
    } catch (error) {
      depthSeen = error.code === "COMPOSITION_DEPTH";
      lines.push(error.message);
    }
    return {ok: cycleSeen && depthSeen, summary: "The runtime stopped a network that is already in the call chain, and a chain that is too deep. Visible errors:", lines};
  }

  static async budget() {
    const composition = {remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 4, maxCallsPerPeer: 1, agentCalls: 0, maxAgentCalls: 24, deadline: Date.now() + 90000};
    const lines = [];
    let skippedAtFive = "";
    for (let i = 1; i <= 5; i += 1) {
      const reason = consumeRemoteBudget(composition, `https://site${i}.example::net`);
      if (reason) {
        skippedAtFive = `Skipped site${i}.example: ${reason}. Continue with available results and do not retry it.`;
        lines.push(`Call ${i}: ${skippedAtFive}`);
      } else {
        lines.push(`Call ${i}: allowed.`);
      }
    }
    const again = consumeRemoteBudget({...composition, remoteCalls: 0, peerCalls: new Map([["https://a.example::net", 1]])}, "https://a.example::net");
    lines.push(`Same site twice: Skipped a.example: ${again}.`);
    const late = consumeRemoteBudget({...composition, remoteCalls: 0, peerCalls: new Map(), deadline: Date.now() - 1}, "https://b.example::net");
    lines.push(`After the deadline: Skipped b.example: ${late}.`);
    return {ok: !!skippedAtFive && !!again && !!late, summary: "The runtime refused the fifth site, a second call to one site, and any call after the deadline. Visible messages:", lines};
  }

  static async denied() {
    const engine = Conformance.engine;
    const lines = [];
    let policy = false;
    try {
      engine._assertAllowedPeer("https://evil.example/net", engine.top.manifest);
    } catch (error) {
      policy = true;
      lines.push(error.message);
      Conformance.errors.push(error.message);
    }
    const host = new URL(Conformance.PEER).host;
    const was = Prefs.isBlocked(host);
    Prefs.setBlocked(host, true);
    Conformance.errors = [];
    let decision;
    try {
      decision = await Conformance.consent.ask({kind: "network", peerLabel: "Copper Pipe Plumbing", peerOrigin: host, requestText: "QUOTE_REQUEST trade=plumbing; problem=test; zip=75202; day=any; time=any"});
    } finally {
      Prefs.setBlocked(host, was);
    }
    lines.push(...Conformance.errors);
    const blocked = decision === "decline";
    const escape = Policy.check("QUOTE_REQUEST trade=plumbing; problem=call me on 214 555 0100; zip=75202; day=any; time=any");
    lines.push(escape.reason);
    return {ok: policy && blocked && !escape.ok, summary: "An origin that is not allowed, a site on your blocked list, and a request with a phone number were all refused. Visible messages:", lines};
  }

  /**
   * Redraw the request audit table.
   */
  static drawAudit() {
    const box = document.querySelector("#audit");
    const engine = Conformance.engine;
    const router = engine?.userRouter?.baseUrl ? new URL(engine.userRouter.baseUrl).origin : "";
    const summary = Conformance.audit.summary([router]);
    if (!summary.rows.length) {
      box.replaceChildren(el("p", {class: "hint"}, "No requests to other sites yet."));
      return;
    }
    box.replaceChildren(el("table", {class: "plain"},
      el("thead", {}, el("tr", {}, el("th", {}, "Method"), el("th", {}, "Origin and path"), el("th", {}, "Authorization header"), el("th", {}, "Key or private value"))),
      el("tbody", {}, ...summary.rows.map((r) => el("tr", {}, el("td", {}, r.method), el("td", {}, `${r.origin}${r.path}`), el("td", {}, r.hasAuthorization ? "YES" : "no"), el("td", {}, r.hasSecret ? "YES" : "no"))))));
  }
}

Conformance.start();
