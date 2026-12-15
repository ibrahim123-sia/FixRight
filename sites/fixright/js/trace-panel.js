// The live trace: a plain list of what the runtime does, built from its trace events.
// It shows the agent, the site, and the fields sent. Private fields show as withheld.
import { el } from "./dom.js";
import { Policy } from "./policy.js";

/**
 * Shows trace events as a readable list.
 */
export class TracePanel {
  /**
   * :param list: The <ol> to fill.
   */
  constructor(list) {
    this.list = list;
    this.started = performance.now();
    this.seen = new Set();
    this.modelCalls = 0;
    this.runStart = 0;
  }

  /**
   * Start listening to a trace bus.
   *
   * :param trace: The runtime's TraceBus.
   */
  attach(trace) {
    trace.addEventListener("event", (event) => this.handle(event.detail));
  }

  /**
   * Remove every line.
   */
  clear() {
    this.list.replaceChildren(el("li", {class: "empty"}, "Nothing yet. Ask FixRight a question to see each step here."));
    this.started = performance.now();
    this.seen.clear();
    this.modelCalls = 0;
  }

  /**
   * Add one line.
   *
   * :param kind: "site", "agent", "ok" or "bad".
   * :param text: The line.
   * :param details: Optional [label, value] pairs, or nodes.
   */
  add(kind, text, details = []) {
    this.list.querySelector(".empty")?.remove();
    const seconds = ((performance.now() - this.started) / 1000).toFixed(1);
    const item = el("li", {class: kind}, el("span", {class: "when"}, `${seconds}s`), text);
    if (details.length) {
      item.append(el("dl", {}, ...details.flatMap(([label, value, cls]) => [el("dt", {}, label), el("dd", {class: cls || ""}, value)])));
    }
    this.list.append(item);
    this.list.scrollTop = this.list.scrollHeight;
  }

  /**
   * Turn one trace event into a line, if it is worth showing.
   *
   * :param ev: The event.
   */
  handle(ev) {
    const key = ev.seq;
    if (this.seen.has(key)) {
      return;
    }
    this.seen.add(key);
    const site = ev.origin || "";
    if (ev.kind === "model_call" && ev.phase === "start") {
      this.modelCalls += 1;
    } else if (ev.kind === "run" && ev.phase === "start") {
      this.modelCalls = 0;
      this.runStart = performance.now();
      this.add("agent", "Your request reached the FixRight concierge.", [["Request", String(ev.input || "").slice(0, 160)]]);
    } else if (ev.kind === "agent" && ev.phase === "start") {
      this.add("agent", `Agent ${ev.agent} started on ${site}.`);
    } else if (ev.kind === "tool" && ev.phase === "start") {
      this.add("agent", `Agent called ${ev.tool}.`);
    } else if (ev.kind === "remote_fetch" && ev.phase === "start") {
      this.add("site", `Reading the published agent files of ${ev.peerOrigin}.`);
    } else if (ev.kind === "remote_fetch" && ev.phase === "end" && ev.status === "error") {
      this.add("bad", `Could not load ${ev.peerOrigin}: ${ev.error}`);
    } else if (ev.kind === "remote_fetch" && ev.phase === "end") {
      this.add("site", `Loaded network ${ev.network} from ${ev.peerOrigin}. It runs here, in your browser.`);
    } else if (ev.kind === "remote_call" && ev.phase === "start") {
      this.remoteCall(ev);
    } else if (ev.kind === "remote_call" && ev.phase === "end") {
      this.add(ev.status === "error" ? "bad" : "ok", ev.status === "error" ? `${ev.peerOrigin} failed: ${ev.error}` : `${ev.peerOrigin} answered.`);
    } else if (ev.kind === "consent") {
      this.add(ev.decision === "declined" ? "bad" : "ok", `Consent for ${ev.peerOrigin}: ${ev.decision}.`);
    } else if (ev.kind === "composition_limit" || ev.kind === "composition_skip") {
      this.add("bad", `Stopped by a limit: ${ev.reason || "composition limit"}.`);
    } else if (ev.kind === "run" && ev.phase === "end") {
      const seconds = ((performance.now() - this.runStart) / 1000).toFixed(1);
      this.add(ev.status === "error" ? "bad" : "ok", ev.status === "error" ? `The request failed: ${ev.error}` : `The request finished in ${seconds} s, with ${this.modelCalls} model calls.`);
    }
  }

  /**
   * Show what was sent to a contractor site, field by field, and what was withheld.
   *
   * :param ev: The remote_call start event.
   */
  remoteCall(ev) {
    const text = ev.requestPayload?.user_message?.text || "";
    const check = Policy.check(text);
    const sly = ev.requestPayload?.sly_data || {};
    const rows = [["To", ev.peerOrigin]];
    for (const field of check.shared) {
      rows.push([`Sent: ${field.name}`, field.value]);
    }
    if (!check.ok) {
      rows.push(["Policy", check.reason, "withheld"]);
    }
    rows.push(["Private context sent", Object.keys(sly).length ? Object.keys(sly).join(", ") : "none"]);
    for (const w of Policy.WITHHELD) {
      rows.push([w, "withheld", "withheld"]);
    }
    this.add("site", `Asked ${ev.peerOrigin} (${ev.network}).`, rows);
  }
}
