// The page's own behaviour: the price list, and the booking form. The form uses the same
// ElectricDesk rules as the assistant's actions.
import { ElectricDesk } from "./desk.js";

/**
 * Drives the business's home page.
 */
export class ElectricPage {
  static data = null;

  /**
   * Start the page once the document is ready.
   *
   * :return: A promise that settles when the price list is shown.
   */
  static async start() {
    const cards = document.querySelector("#service-cards");
    try {
      ElectricPage.data = await ElectricDesk.loadData();
    } catch (error) {
      cards.replaceChildren(ElectricPage.text("p", "The price list could not load. Please phone us."));
      console.error("Could not load data", error);
      return;
    }
    ElectricPage.renderServices();
    ElectricPage.renderFacts();
    ElectricPage.fillServiceSelect();
    document.querySelector("#b-find").addEventListener("click", ElectricPage.findSlots);
    document.querySelector("#booking-form").addEventListener("submit", ElectricPage.submit);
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
    const {business, services} = ElectricPage.data;
    cards.replaceChildren(...services.map((service) => {
      const card = document.createElement("article");
      card.className = "card";
      card.append(
        ElectricPage.text("h3", service.name),
        ElectricPage.text("p", service.description),
        ElectricPage.text("p", `$${service.priceMin} to $${service.priceMax} ${business.currency}`, "price"),
      );
      return card;
    }));
  }

  /**
   * Show the business facts from the data file.
   */
  static renderFacts() {
    const {business} = ElectricPage.data;
    document.querySelector("#fact-area").textContent = business.serviceAreaText;
    document.querySelector("#fact-hours").textContent = business.hours;
    document.querySelector("#fact-phone").textContent = business.phone;
  }

  /**
   * Fill the service drop-down.
   */
  static fillServiceSelect() {
    const select = document.querySelector("#b-service");
    select.replaceChildren(...ElectricPage.data.services.map((service) => {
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
      ElectricPage.setError(name, "");
    }
    const zip = ElectricDesk.checkZip(ElectricPage.data, form.elements.zip.value);
    if (!zip.ok) {
      ElectricPage.setError("zip", zip.reason);
      form.elements.zip.focus();
      return;
    }
    ElectricPage.setStatus("Checking free times...");
    let result;
    try {
      const taken = await ElectricDesk.fetchTaken();
      result = ElectricDesk.freeSlots(ElectricPage.data, taken, {preferredDay: form.elements.preferredDay.value});
    } catch (error) {
      ElectricPage.setStatus(`We could not check free times just now. Please try again or phone us. (${error.message})`, "bad");
      return;
    }
    ElectricPage.setStatus("");
    const box = document.querySelector("#b-slots-box");
    const list = document.querySelector("#b-slots");
    box.hidden = false;
    if (result.slots.length === 0) {
      list.replaceChildren(ElectricPage.text("p", "No free time matches. Try another day."));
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
      requestId: ElectricPage.requestId = ElectricPage.requestId || globalThis.crypto.randomUUID(),
    };
    button.disabled = true;
    ElectricPage.setStatus("Booking...");
    try {
      const taken = await ElectricDesk.fetchTaken();
      const check = ElectricDesk.checkBooking(ElectricPage.data, taken, booking, true);
      for (const name of ["service", "problem", "zip", "slotId", "name", "phone", "address"]) {
        ElectricPage.setError(name, "");
      }
      if (!check.ok) {
        for (const [field, message] of Object.entries(check.errors)) {
          ElectricPage.setError(field === "serviceId" ? "service" : field, message);
        }
        ElectricPage.setStatus("Please fix the problems above.", "bad");
        button.disabled = false;
        return;
      }
      const done = await ElectricDesk.submitBooking(booking);
      if (!done.ok) {
        ElectricPage.setStatus(done.reason, "bad");
        button.disabled = false;
        return;
      }
      ElectricPage.requestId = null;
      const lines = ElectricDesk.summaryLines(ElectricPage.data, booking).join(". ");
      ElectricPage.setStatus(`Booked. Your booking id is ${done.bookingId}. ${lines}.`, "ok");
      form.reset();
      document.querySelector("#b-slots-box").hidden = true;
      document.querySelector("#b-contact").hidden = true;
    } catch (error) {
      // The outcome is unknown. Keep the button off so the visitor does not book twice.
      ElectricPage.setStatus(`${error.message}`, "bad");
    }
  }
}

ElectricPage.start();
