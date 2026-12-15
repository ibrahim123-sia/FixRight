// The page's own behaviour: the price list, and the booking form. The form uses the same
// NorthwindDesk rules as the assistant's actions.
import { NorthwindDesk } from "./desk.js";

/**
 * Drives the business's home page.
 */
export class NorthwindPage {
  static data = null;

  /**
   * Start the page once the document is ready.
   *
   * :return: A promise that settles when the price list is shown.
   */
  static async start() {
    const cards = document.querySelector("#service-cards");
    try {
      NorthwindPage.data = await NorthwindDesk.loadData();
    } catch (error) {
      cards.replaceChildren(NorthwindPage.text("p", "The price list could not load. Please phone us."));
      console.error("Could not load data", error);
      return;
    }
    NorthwindPage.renderServices();
    NorthwindPage.renderFacts();
    NorthwindPage.fillServiceSelect();
    document.querySelector("#b-find").addEventListener("click", NorthwindPage.findSlots);
    document.querySelector("#booking-form").addEventListener("submit", NorthwindPage.submit);
  }

  /**
   * Make an element with text.
   *
   * :param tag: The tag name.
   * :param value: The text.
   * :param className: Optional class.
   * :return: The element.
   */
  static text(tag, value, className = "") {
    const element = document.createElement(tag);
    element.textContent = value;
    if (className) {
      element.className = className;
    }
    return element;
  }

  /**
   * Show the service cards from the data file.
   */
  static renderServices() {
    const cards = document.querySelector("#service-cards");
    const {business, services} = NorthwindPage.data;
    cards.replaceChildren(...services.map((service) => {
      const card = document.createElement("article");
      card.className = "card";
      card.append(
        NorthwindPage.text("h3", service.name),
        NorthwindPage.text("p", service.description),
        NorthwindPage.text("p", `$${service.priceMin} to $${service.priceMax} ${business.currency}`, "price"),
      );
      return card;
    }));
  }

  /**
   * Show the business facts from the data file.
   */
  static renderFacts() {
    const {business} = NorthwindPage.data;
    document.querySelector("#fact-area").textContent = business.serviceAreaText;
    document.querySelector("#fact-hours").textContent = business.hours;
    document.querySelector("#fact-phone").textContent = business.phone;
  }

  /**
   * Fill the service drop-down.
   */
  static fillServiceSelect() {
    const select = document.querySelector("#b-service");
    select.replaceChildren(...NorthwindPage.data.services.map((service) => {
      const option = document.createElement("option");
      option.value = service.id;
      option.textContent = `${service.name} ($${service.priceMin} to $${service.priceMax})`;
      return option;
    }));
  }

  /**
   * Show one message under a field, or clear it.
   *
   * :param name: The field name.
   * :param message: The message, or "" to clear.
   */
  static setError(name, message) {
    const line = document.querySelector(`#b-${name}-error`);
    const input = document.querySelector(`#b-${name}`);
    if (line) {
      line.textContent = message;
      line.hidden = !message;
    }
    if (input) {
      input.setAttribute("aria-invalid", message ? "true" : "false");
    }
  }

  /**
   * Show a status line.
   *
   * :param message: The text.
   * :param kind: "ok", "bad" or "" for neutral.
   */
  static setStatus(message, kind = "") {
    const line = document.querySelector("#b-status");
    line.textContent = message;
    line.className = `status ${kind}`.trim();
    line.hidden = !message;
  }

  /**
   * Look up free times for the chosen day and show them.
   */
  static async findSlots() {
    const form = document.querySelector("#booking-form");
    for (const name of ["service", "problem", "zip", "slotId"]) {
      NorthwindPage.setError(name, "");
    }
    const zip = NorthwindDesk.checkZip(NorthwindPage.data, form.elements.zip.value);
    if (!zip.ok) {
      NorthwindPage.setError("zip", zip.reason);
      form.elements.zip.focus();
      return;
    }
    NorthwindPage.setStatus("Checking free times...");
    let result;
    try {
      const taken = await NorthwindDesk.fetchTaken();
      result = NorthwindDesk.freeSlots(NorthwindPage.data, taken, {preferredDay: form.elements.preferredDay.value});
    } catch (error) {
      NorthwindPage.setStatus(`We could not check free times just now. Please try again or phone us. (${error.message})`, "bad");
      return;
    }
    NorthwindPage.setStatus("");
    const box = document.querySelector("#b-slots-box");
    const list = document.querySelector("#b-slots");
    box.hidden = false;
    if (result.slots.length === 0) {
      list.replaceChildren(NorthwindPage.text("p", "No free time matches. Try another day."));
      document.querySelector("#b-contact").hidden = true;
      return;
    }
    list.replaceChildren(...result.slots.map((slot) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "slotId";
      input.value = slot.id;
      label.append(input, document.createTextNode(`${slot.weekday} ${slot.date}, ${slot.start} to ${slot.end}`));
      return label;
    }));
    document.querySelector("#b-contact").hidden = false;
  }

  /**
   * Check the form with the desk's rules and send the booking.
   *
   * :param event: The submit event.
   */
  static async submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = document.querySelector("#b-submit");
    const booking = {
      slotId: form.querySelector('input[name="slotId"]:checked')?.value || "",
      serviceId: form.elements.serviceId.value,
      problem: form.elements.problem.value,
      zip: form.elements.zip.value,
      name: form.elements.name.value,
      phone: form.elements.phone.value,
      address: form.elements.address.value,
      requestId: NorthwindPage.requestId = NorthwindPage.requestId || globalThis.crypto.randomUUID(),
    };
    button.disabled = true;
    NorthwindPage.setStatus("Booking...");
    try {
      const taken = await NorthwindDesk.fetchTaken();
      const check = NorthwindDesk.checkBooking(NorthwindPage.data, taken, booking, true);
      for (const name of ["service", "problem", "zip", "slotId", "name", "phone", "address"]) {
        NorthwindPage.setError(name, "");
      }
      if (!check.ok) {
        for (const [field, message] of Object.entries(check.errors)) {
          NorthwindPage.setError(field === "serviceId" ? "service" : field, message);
        }
        NorthwindPage.setStatus("Please fix the problems above.", "bad");
        button.disabled = false;
        return;
      }
      const done = await NorthwindDesk.submitBooking(booking);
      if (!done.ok) {
        NorthwindPage.setStatus(done.reason, "bad");
        button.disabled = false;
        return;
      }
      NorthwindPage.requestId = null;
      const lines = NorthwindDesk.summaryLines(NorthwindPage.data, booking).join(". ");
      NorthwindPage.setStatus(`Booked. Your booking id is ${done.bookingId}. ${lines}.`, "ok");
      form.reset();
      document.querySelector("#b-slots-box").hidden = true;
      document.querySelector("#b-contact").hidden = true;
    } catch (error) {
      // The outcome is unknown. Keep the button off so the visitor does not book twice.
      NorthwindPage.setStatus(`${error.message}`, "bad");
    }
  }
}

NorthwindPage.start();
