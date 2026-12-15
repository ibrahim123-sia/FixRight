// The consent gate. The runtime asks before it contacts any contractor origin. This gate
// first checks the request against the privacy policy, then the visitor's blocked list,
// then asks the visitor. A booking request is allowed only if the visitor reviewed that
// exact text first.
import { el, modal } from "./dom.js";
import { Policy } from "./policy.js";
import { Prefs } from "./prefs.js";

/**
 * Decides, for each contact with a contractor site, whether it may go ahead.
 */
export class Consent {
  /**
   * :param report: Called with a message to show the visitor when a request is blocked.
   * :param note: Called with {kind, text} for the trace panel.
   */
  constructor(report, note) {
    this.report = report;
    this.note = note;
    this.reviewed = new Map();
    // Hosts the visitor allowed for this visit. The runtime's own "always" is never used,
    // because it would also skip the check of a booking request.
    this.session = new Set();
    // Maps the runtime's tool name (such as "hvac") to the published label.
    this.labelOf = (name) => name;
    // Maps a tool name to the trade that contractor does, or "" when unknown.
    this.tradeOf = () => "";
  }

  /**
   * Remember that the visitor reviewed one booking request for one site.
   *
   * :param host: The contractor host.
   * :param text: The exact request text.
   */
  approveBooking(host, text) {
    this.reviewed.set(host, text);
  }

  /**
   * Answer the runtime's consent question.
   *
   * :param info: {kind, peerLabel, peerOrigin, requestText, est} from the runtime.
   * :return: A promise of "allow", "always" or "decline".
   */
  async ask(info) {
    const host = info.peerOrigin;
    const label = this.labelOf(info.peerLabel || host);
    const check = Policy.check(info.requestText);
    if (!check.ok) {
      this.block(`Blocked a request to ${label}: ${check.reason}`);
      this.onMissing?.(host, label, `Not asked: ${check.reason}`);
      return "decline";
    }
    if (Prefs.isBlocked(host)) {
      this.block(`Blocked: ${host} is on your blocked list (Contractors page), so ${label} was not contacted.`);
      this.onMissing?.(host, label, "Blocked by you on the Contractors page. It was not contacted.");
      return "decline";
    }
    const expected = this.tradeOf(info.peerLabel);
    if (check.kind === "quote" && expected && check.fields.trade !== expected) {
      this.block(`Blocked: the request asked ${label} about ${check.fields.trade}, but it does ${expected}. Nothing was sent.`);
      this.onMissing?.(host, label, `Not asked: this contractor does ${expected}, not ${check.fields.trade}.`);
      return "decline";
    }
    if (check.kind === "booking") {
      const reviewed = this.reviewed.get(host);
      this.reviewed.delete(host);
      if (reviewed !== String(info.requestText).trim()) {
        this.block(`Blocked: the booking request to ${label} was not the one you reviewed, so nothing was sent.`);
        return "decline";
      }
      this.note({kind: "ok", text: `Booking request to ${host} matches what you reviewed.`});
      return "allow";
    }
    if (this.session.has(host)) {
      return "allow";
    }
    const choice = await modal((done) => this.dialog(done, label, host, check), `Allow contact with ${label}`);
    if (choice === "allow" || choice === "always") {
      if (choice === "always") {
        this.session.add(host);
      }
      return "allow";
    }
    this.note({kind: "bad", text: `You declined to contact ${host}.`});
    this.onMissing?.(host, label, "You declined to contact this site, so it gave no quote.");
    return "decline";
  }

  /**
   * Show a blocked request to the visitor and the trace.
   *
   * :param message: What was blocked and why.
   */
  block(message) {
    this.report(message);
    this.note({kind: "bad", text: message});
  }

  /**
   * Build the consent dialog's content.
   *
   * :param done: Closes the dialog with a value.
   * :param label: The contractor's name.
   * :param host: The contractor's host.
   * :param check: The policy check of the request.
   * :return: The nodes.
   */
  dialog(done, label, host, check) {
    return [
      el("h2", {}, `Allow FixRight to ask ${label}?`),
      el("p", {}, "This site is a separate business with its own website and its own agent."),
      el("p", {class: "origin"}, host),
      el("h3", {}, "Purpose"),
      el("p", {}, "Ask its published agent for a price range and free times. Its agent runs in your browser, on your chosen AI router. The site never receives your AI key."),
      el("h3", {}, "What will be sent"),
      el("table", {class: "plain"}, el("tbody", {}, ...check.shared.map((f) => el("tr", {}, el("th", {scope: "row"}, f.name), el("td", {}, f.value))))),
      el("h3", {}, "What will not be sent"),
      el("ul", {}, ...check.withheld.map((w) => el("li", {class: "withheld"}, `${w}: withheld`))),
      el("div", {class: "btns"},
        el("button", {type: "button", on: {click: () => done("allow")}}, "Allow once"),
        el("button", {type: "button", class: "secondary", on: {click: () => done("always")}}, "Allow this site for this visit"),
        el("button", {type: "button", class: "secondary", on: {click: () => done("decline")}}, "Decline")),
    ];
  }
}
