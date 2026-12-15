// The page's own behaviour: the price list, and the booking form. The form uses the same
// PlumberDesk rules as the assistant's actions.
import { PlumberDesk } from "./desk.js";

/**
 * Drives the business's home page.
 */
export class PlumberPage {
  static data = null;

  /**
   * Start the page once the document is ready.
   *
   * :return: A promise that settles when the price list is shown.
   */
  static async start() {
    const cards = document.querySelector("#service-cards");
    try {
      PlumberPage.data = await PlumberDesk.loadData();
    } catch (error) {
      cards.replaceChildren(PlumberPage.text("p", "The price list could not load. Please phone us."));
      console.error("Could not load data", error);
      return;
    }
    PlumberPage.renderServices();
    PlumberPage.renderFacts();
    PlumberPage.fillServiceSelect();
    document.querySelector("#b-find").addEventListener("click", PlumberPage.findSlots);
    document.querySelector("#booking-form").addEventListener("submit", PlumberPage.submit);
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
    const {business, services} = PlumberPage.data;
    cards.replaceChildren(...services.map((service) => {
      const card = document.createElement("article");
      card.className = "card";
      card.append(
        PlumberPage.text("h3", service.name),
        PlumberPage.text("p", service.description),
        PlumberPage.text("p", `$${service.priceMin} to $${service.priceMax} ${business.currency}`, "price"),
      );
      return card;
    }));
  }

  /**
   * Show the business facts from the data file.
   */
  static renderFacts() {
    const {business} = PlumberPage.data;
    document.querySelector("#fact-area").textContent = business.serviceAreaText;
    document.querySelector("#fact-hours").textContent = business.hours;
    document.querySelector("#fact-phone").textContent = business.phone;
  }

  /**
   * Fill the service drop-down.
   */
  static fillServiceSelect() {
    const select = document.querySelector("#b-service");
    select.replaceChildren(...PlumberPage.data.services.map((service) => {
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
      PlumberPage.setError(name, "");
    }
    const zip = PlumberDesk.checkZip(PlumberPage.data, form.elements.zip.value);
    if (!zip.ok) {
      PlumberPage.setError("zip", zip.reason);
      form.elements.zip.focus();
      return;
    }
    PlumberPage.setStatus("Checking free times...");
    let result;
    try {
      const taken = await PlumberDesk.fetchTaken();
      result = PlumberDesk.freeSlots(PlumberPage.data, taken, {preferredDay: form.elements.preferredDay.value});
    } catch (error) {
      PlumberPage.setStatus(`We could not check free times just now. Please try again or phone us. (${error.message})`, "bad");
      return;
    }
    PlumberPage.setStatus("");
    const box = document.querySelector("#b-slots-box");
    const list = document.querySelector("#b-slots");
    box.hidden = false;
    if (result.slots.length === 0) {
      list.replaceChildren(PlumberPage.text("p", "No free time matches. Try another day."));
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
      requestId: PlumberPage.requestId = PlumberPage.requestId || globalThis.crypto.randomUUID(),
    };
    button.disabled = true;
    PlumberPage.setStatus("Booking...");
    try {
      const taken = await PlumberDesk.fetchTaken();
      const check = PlumberDesk.checkBooking(PlumberPage.data, taken, booking, true);
      for (const name of ["service", "problem", "zip", "slotId", "name", "phone", "address"]) {
        PlumberPage.setError(name, "");
      }
      if (!check.ok) {
        for (const [field, message] of Object.entries(check.errors)) {
          PlumberPage.setError(field === "serviceId" ? "service" : field, message);
        }
        PlumberPage.setStatus("Please fix the problems above.", "bad");
        button.disabled = false;
        return;
      }
      const done = await PlumberDesk.submitBooking(booking);
      if (!done.ok) {
        PlumberPage.setStatus(done.reason, "bad");
        button.disabled = false;
        return;
      }
      PlumberPage.requestId = null;
      const lines = PlumberDesk.summaryLines(PlumberPage.data, booking).join(". ");
      PlumberPage.setStatus(`Booked. Your booking id is ${done.bookingId}. ${lines}.`, "ok");
      form.reset();
      document.querySelector("#b-slots-box").hidden = true;
      document.querySelector("#b-contact").hidden = true;
    } catch (error) {
      // The outcome is unknown. Keep the button off so the visitor does not book twice.
      PlumberPage.setStatus(`${error.message}`, "bad");
    }
  }
}

PlumberPage.start();
