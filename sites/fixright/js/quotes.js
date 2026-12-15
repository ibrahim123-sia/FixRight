// Quote cards and the booking review. A card shows one contractor's own answer, read and
// checked by Policy.readQuote. The model never decides what a card says.
import { el, modal, priceText } from "./dom.js";
import { Policy } from "./policy.js";

/**
 * Shows each contractor's answer as a card, and runs the review before a booking.
 */
export class QuoteBoard {
  /**
   * :param options: {list, result, consent, send, toolFor}.
   *   list: the element for cards. result: the element for the booking result.
   *   consent: the Consent gate. send(text): puts a message in the chat.
   *   toolFor(host): the tool name of a contractor host, such as "plumber".
   */
  constructor({list, result, consent, send, toolFor}) {
    this.list = list;
    this.result = result;
    this.consent = consent;
    this.send = send;
    this.toolFor = toolFor;
    this.cards = new Map();
    this.waiting = false;
  }

  /**
   * Start a new round of quotes: forget the old cards.
   */
  reset() {
    this.cards.clear();
    this.waiting = true;
    this.render();
  }

  /**
   * Called when a reply has finished. The list is never left empty after a reply: if no
   * contractor gave a quote, it says so and why.
   *
   * :param text: The concierge's final reply, or "".
   * :param error: The error message when the request failed, or "".
   */
  finish(text, error = "") {
    this.waiting = false;
    if (this.cards.size === 0) {
      const reason = error
        ? `The request failed: ${error}`
        : (String(text || "").trim().slice(0, 400) || "No contractor gave a quote this time. See the steps above for why.");
      this.list.replaceChildren(el("article", {class: "card quote"}, el("h3", {}, "No quotes to compare yet"), el("p", {}, reason)));
      return;
    }
    this.render();
  }

  /**
   * Take the answer of one contractor call.
   *
   * :param call: {host, label, url, requestText, text, error}. text is the contractor's
   *   answer; error is set when the call failed.
   */
  take(call) {
    const request = Policy.parse(call.requestText);
    if (request.kind === "booking") {
      this.showBooking(call, request);
      return;
    }
    if (request.kind !== "quote") {
      return;
    }
    const entry = {host: call.host, label: call.label, url: call.url, request: request.fields};
    if (call.error) {
      entry.error = `No answer: ${call.error}`;
    } else {
      const read = Policy.readQuote(call.text);
      if (read.ok) {
        entry.quote = read.quote;
      } else {
        entry.error = read.reason;
      }
    }
    this.cards.set(call.host, entry);
    this.render();
  }

  /**
   * Show a call the visitor declined, or that was blocked, so the board is honest.
   *
   * :param host: The contractor host.
   * :param label: Its name.
   * :param reason: Why there is no quote.
   */
  missing(host, label, reason) {
    if (!this.cards.has(host)) {
      this.cards.set(host, {host, label, error: reason});
      this.render();
    }
  }

  /**
   * Draw every card.
   */
  render() {
    const entries = [...this.cards.values()];
    if (entries.length === 0) {
      this.list.replaceChildren(el("p", {class: "empty"}, this.waiting
        ? "Asking the contractor sites. Their answers will appear here."
        : "No quotes yet. Ask about a problem above."));
      return;
    }
    const priced = entries.filter((e) => e.quote?.canHelp);
    const lowest = priced.length ? Math.min(...priced.map((e) => e.quote.priceMin)) : null;
    const firstSlot = (e) => e.quote?.slots?.[0]?.id || "";
    const slotted = priced.filter((e) => firstSlot(e));
    const earliest = slotted.length ? slotted.map(firstSlot).sort()[0] : null;
    this.list.replaceChildren(...entries.map((e) => this.card(e, lowest, earliest)));
  }

  /**
   * Make one card.
   *
   * :param entry: The card's data.
   * :param lowest: The lowest minimum price among the cards that can help.
   * :param earliest: The earliest first slot id among the cards.
   * :return: The card element.
   */
  card(entry, lowest, earliest) {
    const head = [el("h3", {}, entry.label), el("p", {class: "host"}, entry.host)];
    if (entry.error) {
      return el("article", {class: "card quote bad"}, ...head, el("p", {}, entry.error));
    }
    const q = entry.quote;
    if (!q.canHelp) {
      return el("article", {class: "card quote"}, ...head,
        el("p", {class: "service"}, "Cannot help with this job"),
        q.safetyAlert ? el("p", {class: "alert"}, q.safetyAlert) : null,
        el("p", {class: "notes"}, q.notes || "The contractor gave no reason."));
    }
    const badges = [];
    if (q.priceMin === lowest) {
      badges.push(el("span", {class: "badge"}, "Lowest price"));
    }
    if (earliest && q.slots[0]?.id === earliest) {
      badges.push(el("span", {class: "badge"}, "Earliest slot"));
    }
    return el("article", {class: "card quote"}, ...head,
      el("div", {}, ...badges),
      el("p", {class: "service"}, q.service),
      el("p", {class: "price"}, priceText(q.priceMin, q.priceMax, q.currency)),
      q.safetyAlert ? el("p", {class: "alert"}, q.safetyAlert) : null,
      q.slots.length === 0 && q.slotsStatus === "unavailable"
        ? el("p", {class: "alert"}, "Times unavailable right now. The price range above still applies. Try again in a moment, or contact the business directly.")
        : null,
      q.slots.length
        ? el("div", {}, el("p", {class: "hint"}, "Free arrival windows (not exact arrival times). Choose one to review the booking:"),
          el("ul", {class: "slots"}, ...q.slots.map((slot) => el("li", {},
            el("button", {type: "button", on: {click: () => this.review(entry, slot)}},
              el("span", {}, `${slot.weekday} ${slot.date}, ${slot.start} to ${slot.end}`), el("span", {}, "Choose"))))))
        : (q.slotsStatus === "unavailable" ? null : el("p", {class: "notes"}, "No free times match your preferred day. Try another day.")),
      el("p", {class: "notes"}, q.notes));
  }

  /**
   * Show the review screen before a booking request is sent, and send it on confirm.
   *
   * :param entry: The card.
   * :param slot: The chosen slot.
   * :return: A promise that settles when the visitor has chosen.
   */
  async review(entry, slot) {
    const text = Policy.bookingText({
      slot_id: slot.id,
      service_id: entry.quote.serviceId,
      zip: entry.request.zip,
      problem: entry.request.problem,
    });
    const check = Policy.check(text);
    if (!check.ok) {
      this.consent.block(`The booking request was blocked: ${check.reason}`);
      return;
    }
    const tool = this.toolFor(entry.host);
    if (!tool) {
      this.consent.block(`There is no link for ${entry.host}, so it cannot be booked from here.`);
      return;
    }
    const choice = await modal((done) => [
      el("h2", {}, "Review before sending"),
      el("p", {}, "Nothing has been sent yet. Check where it goes and what it says."),
      el("h3", {}, "Destination"),
      el("p", {class: "origin"}, entry.url || entry.host),
      el("h3", {}, "Exact booking request"),
      el("table", {class: "plain"}, el("tbody", {}, ...check.shared.map((f) => el("tr", {}, el("th", {scope: "row"}, f.name), el("td", {}, f.value))))),
      el("h3", {}, "Your details"),
      el("p", {}, `FixRight does not send your name, phone number or address. After you confirm, a window from ${entry.host} opens. You type your details there, and only that business receives them.`),
      el("ul", {}, ...check.withheld.map((w) => el("li", {class: "withheld"}, `${w}: not sent by FixRight`))),
      el("div", {class: "btns"},
        el("button", {type: "button", on: {click: () => done("send")}}, "Send booking request"),
        el("button", {type: "button", class: "secondary", on: {click: () => done("cancel")}}, "Cancel")),
    ], "Review before sending");
    if (choice !== "send") {
      return;
    }
    this.waitForWindow(entry.label);
    this.consent.approveBooking(entry.host, text);
    this.send(`BOOK ${tool}: ${text}`);
  }

  /**
   * Show the booking request status, with a button that opens the contractor's booking
   * window. Browsers allow a window to open only from a click, so the runtime asks the
   * visitor to click "Open ..." in the chat. This button clicks that same control for the
   * visitor, so it works even when the chat message is out of sight, and a blocked popup
   * can be tried again.
   *
   * :param label: The contractor's name.
   */
  waitForWindow(label) {
    const button = el("button", {type: "button", disabled: true}, "Open booking window");
    const status = el("p", {class: "status"}, `Booking request sent to ${label}. Getting its booking window ready...`);
    this.result.replaceChildren(status, el("div", {class: "actions", style: "margin-top:10px"}, button),
      el("p", {class: "hint"}, "If nothing opens, allow pop-ups for this site and press the button again."));
    const find = () => [...document.querySelectorAll("#ns-msgs button")].reverse().find((b) => /^Open /.test(b.textContent.trim()) && !b.disabled);
    button.addEventListener("click", () => {
      const open = find();
      if (open) {
        open.click();
        status.textContent = `The booking window for ${label} should be open. Type your details there and confirm.`;
      }
    });
    const started = Date.now();
    const timer = setInterval(() => {
      if (find()) {
        button.disabled = false;
        status.textContent = `${label} is ready. Press Open booking window, then type your details there.`;
        clearInterval(timer);
      } else if (Date.now() - started > 120000) {
        clearInterval(timer);
        status.textContent = `${label} did not get its booking window ready. Nothing was booked. Try again.`;
      }
    }, 400);
  }

  /**
   * Show the outcome of a booking call. A booking counts only with a valid booking id.
   *
   * :param call: {host, label, text, error}.
   * :param request: The parsed request.
   */
  showBooking(call, request) {
    if (call.error) {
      this.result.replaceChildren(el("div", {class: "status bad"},
        el("strong", {}, "The booking outcome is unknown. "),
        `${call.label} did not confirm: ${call.error} Do not try again from here. Check with ${call.label} before booking anywhere else.`));
      return;
    }
    const read = Policy.readBooking(call.text);
    if (!read.booked) {
      this.result.replaceChildren(el("div", {class: "status bad"},
        el("strong", {}, "Not booked. "), read.reason));
      return;
    }
    this.result.replaceChildren(el("div", {class: "status ok"},
      el("h3", {}, `Booked with ${call.label}`),
      el("p", {}, `Booking id: ${read.bookingId}`),
      el("ul", {}, ...read.summary.map((line) => el("li", {}, line))),
      el("p", {}, `You typed your name, phone and address in ${call.host}'s own window. FixRight never saw them.`)));
  }
}
