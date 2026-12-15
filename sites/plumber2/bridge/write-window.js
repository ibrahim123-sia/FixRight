// The booking write this site shares with other agent sites. bridge-actions.js registers it.
//
// A caller's booking runs in a window on this site that the visitor sees. The window shows
// exactly what will be booked and the visitor types their own name, phone and address here,
// so those details never pass through any agent. The calling assistant gets back only the
// booking id and what was booked.
import { RiverbendDesk } from "../js/desk.js";

/**
 * Shares one write, a booking, with the rules the page's own form uses.
 */
export class WriteWindow {
  /**
   * The sites allowed to make this write, as exact origins with the port. Never "*".
   * Local entries are for development on this machine; deployed origins are added at
   * release.
   */
  static CALLERS = [
    "https://fixright-rho.vercel.app",
    "http://127.0.0.1:8080",
    "http://localhost:8080",
    "http://127.0.0.1:8090",
    "http://localhost:8090",
  ];

  /**
   * The visitor's own details, which the agents never see.
   */
  static FIELDS = [
    {name: "name", label: "Full name", type: "text", autocomplete: "name", maxLength: 80},
    {name: "phone", label: "Phone number", type: "tel", autocomplete: "tel", maxLength: 30},
    {name: "address", label: "Street address of the job", type: "text", autocomplete: "street-address", maxLength: 120},
  ];

  static SITE_NAME = "Riverbend Plumbing & Drain";

  static CONFIRM_LABEL = "Book this visit";

  /**
   * Describe the shared write.
   *
   * :return: The action definition.
   */
  static definition() {
    return {
      name: "request_booking",
      description: "Book a free arrival window with this business in one call. First call get_free_slots and use a slot id from its result, and get_price_range for the service id. A window opens on this site where the visitor checks the booking and types their own name, phone and address, so never ask for them and never put them in the request. It returns only once the visitor has confirmed or cancelled there. Returns ok true with the booking id and what was booked, or ok false with the reason, such as the visitor cancelling.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: WriteWindow.CALLERS,
      // The window below shows the booking and asks the visitor to confirm or cancel, so
      // the bridge's generic dialog of the raw arguments is not needed.
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slotId", "serviceId", "problem", "zip"],
        properties: {
          slotId: {type: "string", maxLength: 20, description: "Slot id from get_free_slots, such as 2026-12-20@10:00."},
          serviceId: {type: "string", maxLength: 40, description: "Service id from get_price_range."},
          problem: {type: "string", maxLength: 500, description: "A short summary of the problem. No name, phone or address."},
          zip: {type: "string", maxLength: 5, description: "The 5-digit ZIP code of the job."},
        },
      },
      execute: WriteWindow.start,
    };
  }

  /**
   * Check the request with the site's rules, then ask the visitor in this window.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the visitor's cancel.
   */
  static async start(args, context) {
    const data = await RiverbendDesk.loadData();
    const taken = await RiverbendDesk.fetchTaken();
    const check = RiverbendDesk.checkBooking(data, taken, args, false);
    if (!check.ok) {
      return {ok: false, reason: check.reason, field: check.field};
    }
    const state = {
      data: data,
      request: {slotId: args.slotId, serviceId: args.serviceId, problem: args.problem, zip: args.zip},
      caller: WriteWindow.hostOf(context?.callerOrigin),
      requestId: globalThis.crypto.randomUUID(),
      done: false,
      busy: false,
    };
    return new Promise((resolve, reject) => {
      state.resolve = resolve;
      state.reject = reject;
      WriteWindow.showForm(state);
    });
  }

  /**
   * Show what will be booked and the details form, and wait for the visitor.
   *
   * :param state: The window's state.
   */
  static showForm(state) {
    document.title = `Confirm booking - ${WriteWindow.SITE_NAME}`;
    WriteWindow.addStyles();
    const box = WriteWindow.element("main", "", "write-window");
    box.append(WriteWindow.intro(state), WriteWindow.summaryCard(state), WriteWindow.form(state, box));
    document.body.append(WriteWindow.header(), box);
    state.form.elements[WriteWindow.FIELDS[0].name].focus();
  }

  /**
   * Add the site's stylesheet to the page head.
   */
  static addStyles() {
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);
  }

  /**
   * Make the site's header, so the visitor sees whose window this is.
   *
   * :return: The header element.
   */
  static header() {
    const header = document.createElement("header");
    header.className = "site-header";
    header.append(WriteWindow.element("span", WriteWindow.SITE_NAME, "brand"));
    return header;
  }

  /**
   * Say which site asked for this, and where the visitor's details go.
   *
   * :param state: The window's state, with the caller's host.
   * :return: The intro section.
   */
  static intro(state) {
    const intro = WriteWindow.element("section", "", "intro");
    intro.append(
      WriteWindow.element("h1", "Confirm your booking"),
      WriteWindow.element("p", `The assistant on ${state.caller} asked us to book this for you. Type your details here, not in the chat. They are sent only to ${WriteWindow.SITE_NAME}. The chat gets the booking id and what was booked, not your details.`),
    );
    return intro;
  }

  /**
   * Show what will be booked, with the business's own prices.
   *
   * :param state: The window's state with the request.
   * :return: The summary section.
   */
  static summaryCard(state) {
    const card = WriteWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "What you are confirming");
    card.append(WriteWindow.element("h2", "What you are booking"));
    for (const line of RiverbendDesk.summaryLines(state.data, state.request)) {
      card.append(WriteWindow.element("p", line));
    }
    card.append(WriteWindow.element("p", state.data.business.arrivalNote));
    return card;
  }

  /**
   * Make the details form, with the confirm button and Cancel.
   *
   * :param state: The window's state. The form and its error lines are stored on it.
   * :param box: The window's content, replaced once the visitor confirms or cancels.
   * :return: The form.
   */
  static form(state, box) {
    const form = WriteWindow.element("form", "", "panel");
    form.noValidate = true;
    state.form = form;
    state.messages = {};
    state.messages.request = WriteWindow.message("request");
    state.messages.request.setAttribute("role", "alert");
    const fieldset = document.createElement("fieldset");
    fieldset.append(WriteWindow.element("legend", "Your details"));
    for (const field of WriteWindow.FIELDS) {
      fieldset.append(WriteWindow.field(state, field));
    }
    const confirmButton = WriteWindow.element("button", WriteWindow.CONFIRM_LABEL);
    confirmButton.type = "submit";
    state.confirmButton = confirmButton;
    const cancelButton = WriteWindow.element("button", "Cancel", "secondary");
    cancelButton.type = "button";
    const actions = WriteWindow.element("div", "", "actions");
    actions.append(confirmButton, cancelButton);
    form.append(state.messages.request, fieldset, actions);
    form.addEventListener("submit", WriteWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", WriteWindow.cancel.bind(null, state, box));
    return form;
  }

  /**
   * Make one labelled input with its error line.
   *
   * :param state: The window's state. The field's error line is stored on it.
   * :param field: The field from FIELDS.
   * :return: The field's wrapper.
   */
  static field(state, field) {
    const id = `write-${field.name}`;
    const wrap = WriteWindow.element("div", "", "field");
    const label = WriteWindow.element("label", field.label);
    label.htmlFor = id;
    const input = document.createElement("input");
    input.id = id;
    input.name = field.name;
    input.type = field.type;
    input.autocomplete = field.autocomplete;
    input.maxLength = field.maxLength;
    input.required = true;
    state.messages[field.name] = WriteWindow.message(field.name);
    input.setAttribute("aria-describedby", state.messages[field.name].id);
    wrap.append(label, input, state.messages[field.name]);
    return wrap;
  }

  /**
   * Check the details with the site's rules, then send the booking.
   *
   * :param state: The window's state.
   * :param box: The window's content, replaced once the booking is made.
   * :param event: The submit event.
   */
  static async submit(state, box, event) {
    event.preventDefault();
    if (state.done || state.busy) {
      return;
    }
    const details = {};
    for (const field of WriteWindow.FIELDS) {
      details[field.name] = state.form.elements[field.name].value;
    }
    const booking = {...state.request, ...details, requestId: state.requestId};
    state.busy = true;
    state.confirmButton.disabled = true;
    try {
      const taken = await RiverbendDesk.fetchTaken();
      const check = RiverbendDesk.checkBooking(state.data, taken, booking, true);
      WriteWindow.showErrors(state, check.ok ? {} : check.errors);
      if (!check.ok) {
        state.busy = false;
        state.confirmButton.disabled = false;
        return;
      }
      const done = await RiverbendDesk.submitBooking(booking);
      if (!done.ok) {
        WriteWindow.showErrors(state, {[done.field in state.messages ? done.field : "request"]: done.reason});
        state.busy = false;
        state.confirmButton.disabled = false;
        return;
      }
      state.done = true;
      box.replaceChildren(WriteWindow.confirmation(state, done, details));
      state.resolve(WriteWindow.result(state, done));
    } catch (error) {
      // The outcome is unknown. Do not offer another try: it could book twice.
      state.done = true;
      const notice = WriteWindow.element("section", "", "panel");
      notice.append(
        WriteWindow.element("h2", "We could not confirm the booking"),
        WriteWindow.element("p", "It may or may not have been made. Please do not try again. Call us on the phone number on our site to check."),
      );
      box.replaceChildren(notice);
      state.reject(error);
    }
  }

  /**
   * Show each error under its field, mark the field invalid, and focus the first one.
   *
   * :param state: The window's state, with the form and its error lines.
   * :param errors: The errors by field name, empty when all is fine.
   */
  static showErrors(state, errors) {
    let first = null;
    for (const name of Object.keys(state.messages)) {
      const text = errors[name] || "";
      state.messages[name].textContent = text;
      state.messages[name].hidden = !text;
      const input = state.form.elements[name];
      if (input) {
        input.setAttribute("aria-invalid", text ? "true" : "false");
        if (text && !first) {
          first = input;
        }
      }
    }
    first?.focus();
  }

  /**
   * Show the result in this window, with what the visitor typed so they can check it here.
   *
   * :param state: The window's state with the caller's host.
   * :param done: The API's result with the booking id.
   * :param details: What the visitor typed.
   * :return: The confirmation section.
   */
  static confirmation(state, done, details) {
    const box = WriteWindow.element("section", "", "confirmation panel");
    box.append(
      WriteWindow.element("h2", "Booked"),
      WriteWindow.element("p", `Your booking id is ${done.bookingId}.`),
      ...RiverbendDesk.summaryLines(state.data, state.request).map((line) => WriteWindow.element("p", line)),
      WriteWindow.element("p", `Name: ${details.name.trim()}`),
      WriteWindow.element("p", `Phone: ${details.phone.trim()}`),
      WriteWindow.element("p", `Address: ${details.address.trim()}`),
      WriteWindow.element("p", `You can close this window. The chat on ${state.caller} shows the booking id.`),
    );
    return box;
  }

  /**
   * End the action without a change, after the visitor clicks Cancel.
   *
   * :param state: The window's state.
   * :param box: The window's content.
   */
  static cancel(state, box) {
    if (state.done || state.busy) {
      return;
    }
    state.done = true;
    const notice = WriteWindow.element("section", "", "panel");
    notice.append(
      WriteWindow.element("h2", "Cancelled"),
      WriteWindow.element("p", `Nothing was booked. You can close this window. The chat on ${state.caller} carries on.`),
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      reason: "The visitor cancelled in this site's window. Nothing was booked.",
    });
  }

  /**
   * Describe the result for the calling assistant. It leaves out what the visitor typed.
   *
   * :param state: The window's state.
   * :param done: The API's result.
   * :return: The booking id and what was booked.
   */
  static result(state, done) {
    return {
      ok: true,
      booking_id: done.bookingId,
      summary: RiverbendDesk.summaryLines(state.data, state.request),
      note: "Done. The visitor checked it and typed their details in this site's window. No contact details are shared with the chat.",
    };
  }

  /**
   * Give the host of the calling site, for the window's text.
   *
   * :param origin: The caller's origin from the bridge, if any.
   * :return: The host, or "another site" when the origin is missing or not a URL.
   */
  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag name.
   * :param text: The text.
   * :param className: The class, or "" for none.
   * :return: The element.
   */
  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }

  /**
   * Make a hidden error line for one field.
   *
   * :param name: The field's name, for the line's id.
   * :return: The element.
   */
  static message(name) {
    const line = WriteWindow.element("p", "", "field-error");
    line.id = `write-${name}-error`;
    line.hidden = true;
    return line;
  }
}
