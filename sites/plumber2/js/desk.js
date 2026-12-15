// Business rules for Riverbend Plumbing & Drain. The page form, the site actions, the bridge
// and the booking API all use this one module, so they follow the same rules.
// It has no browser-only code at load time, so Node tests and the API can import it.

/**
 * Prices, free times, the service area and booking checks for the plumber.
 * All prices and times come from the JSON files in data/, never from a model.
 */
export class RiverbendDesk {
  /**
   * Words that mean the visitor may be in danger. The desk then tells them to get safe
   * first and never offers an exact arrival time.
   */
  static DANGER = [
    /gas\s+(smell|leak|odou?r)|smell\w*\s+(of\s+)?gas|smells?\s+like\s+gas/i,
    /spark(s|ing)?\b/i,
    /flood(ed|ing)?\b.*\b(outlet|socket|electric|power|fuse|panel|wire|wiring)/i,
    /\b(outlet|socket|electric\w*|power|fuse|panel|wire|wiring)\b.*flood(ed|ing)?/i,
    /water\b.*\b(near|around|in)\b.*\b(outlet|socket|electric|fuse|panel)/i,
    /electric(al)?\s+shock|shocked/i,
    /carbon\s+monoxide/i,
    /burning\s+smell|smell\w*\s+(of\s+)?burn|smoke\b/i,
  ];

  /**
   * The safety text shown with every answer when DANGER matches.
   */
  static SAFETY_TEXT = "Safety first. If you smell gas, see sparks, or have flooding near electrical power, leave the area now and call your local emergency number or your gas utility. Do not book online first. We cannot promise an exact arrival time.";

  static WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

  static WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  /**
   * Load the three data files. Paths resolve from this module, so a subpath works.
   *
   * :param base: Folder URL of the data files. Defaults to ../data/ next to this module.
   * :return: A promise of {business, services, availability}.
   * :raises Error: When a file cannot be read.
   */
  static async loadData(base = new URL("../data/", import.meta.url)) {
    const read = async (name) => {
      const response = await fetch(new URL(name, base));
      if (!response.ok) {
        throw new Error(`Could not read ${name}: HTTP ${response.status}`);
      }
      return response.json();
    };
    const [business, services, availability] = await Promise.all([
      read("business.json"),
      read("services.json"),
      read("availability.json"),
    ]);
    return {business, services: services.services, availability};
  }

  /**
   * Get today's date and weekday in the business time zone.
   *
   * :param data: The loaded data.
   * :param now: The current time.
   * :return: {date: "YYYY-MM-DD", weekday: "Tuesday", minutes: minutes since midnight}.
   */
  static today(data, now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: data.business.timezone,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now);
    const get = (type) => parts.find((p) => p.type === type).value;
    const date = `${get("year")}-${get("month")}-${get("day")}`;
    return {
      date,
      weekday: RiverbendDesk.weekdayName(date),
      minutes: Number(get("hour")) * 60 + Number(get("minute")),
    };
  }

  /**
   * Add days to a YYYY-MM-DD date.
   *
   * :param date: The date.
   * :param days: How many days to add.
   * :return: The new YYYY-MM-DD date.
   */
  static addDays(date, days) {
    const moment = new Date(`${date}T12:00:00Z`);
    moment.setUTCDate(moment.getUTCDate() + days);
    return moment.toISOString().slice(0, 10);
  }

  /**
   * Name the weekday of a YYYY-MM-DD date.
   *
   * :param date: The date.
   * :return: The weekday name, such as "Saturday".
   */
  static weekdayName(date) {
    return RiverbendDesk.WEEKDAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()];
  }

  /**
   * Check whether text describes a danger.
   *
   * :param text: What the visitor wrote.
   * :return: The safety text, or null.
   */
  static safetyAlert(text) {
    const source = String(text || "");
    return RiverbendDesk.DANGER.some((pattern) => pattern.test(source)) ? RiverbendDesk.SAFETY_TEXT : null;
  }

  /**
   * List the services without internal matching words.
   *
   * :param data: The loaded data.
   * :return: The business facts and the services with price ranges.
   */
  static listServices(data) {
    return {
      business: data.business.name,
      trade: data.business.trade,
      phone: data.business.phone,
      hours: data.business.hours,
      serviceArea: data.business.serviceAreaText,
      currency: data.business.currency,
      arrivalNote: data.business.arrivalNote,
      services: data.services.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        price_min: s.priceMin,
        price_max: s.priceMax,
      })),
    };
  }

  /**
   * Check a ZIP code against the service area.
   *
   * :param data: The loaded data.
   * :param zip: The ZIP text.
   * :return: {ok: true} or {ok: false, reason}.
   */
  static checkZip(data, zip) {
    const clean = String(zip || "").trim();
    if (!/^\d{5}$/.test(clean)) {
      return {ok: false, reason: "Enter a 5-digit ZIP code."};
    }
    if (!data.business.serviceZips.includes(clean)) {
      return {ok: false, reason: `${clean} is outside our service area (${data.business.serviceAreaText}).`};
    }
    return {ok: true};
  }

  /**
   * Pick the service that best matches a problem, by counting keyword hits.
   *
   * :param data: The loaded data.
   * :param problem: The problem in plain words.
   * :return: The service, or null when nothing matches.
   */
  static matchService(data, problem) {
    const text = String(problem || "").toLowerCase();
    let best = null;
    let bestScore = 0;
    for (const service of data.services) {
      let score = 0;
      for (const word of service.keywords) {
        if (text.includes(word)) {
          score += word.includes(" ") ? 2 : 1;
        }
      }
      if (score > bestScore) {
        best = service;
        bestScore = score;
      }
    }
    return best;
  }

  /**
   * Answer a quote request: can we help, which service, and the price range.
   *
   * :param data: The loaded data.
   * :param args: {problem, zip, serviceId?}.
   * :return: {can_help, service, service_id, price_min, price_max, currency, notes, reason?, safety_alert?}.
   */
  static quote(data, args) {
    const problem = String(args.problem || "").trim();
    const result = {
      can_help: false,
      service: null,
      service_id: null,
      price_min: null,
      price_max: null,
      currency: data.business.currency,
      notes: "",
    };
    const alert = RiverbendDesk.safetyAlert(problem);
    if (alert) {
      result.safety_alert = alert;
    }
    if (problem.length < 3) {
      result.reason = "Tell us what the problem is.";
      return result;
    }
    const zip = RiverbendDesk.checkZip(data, args.zip);
    if (!zip.ok) {
      result.reason = zip.reason;
      return result;
    }
    let service = null;
    if (args.serviceId) {
      service = data.services.find((s) => s.id === args.serviceId) || null;
    }
    service = service || RiverbendDesk.matchService(data, problem);
    if (!service) {
      result.reason = `This does not look like a ${data.business.trade} job we cover: ${data.business.coverText}.`;
      return result;
    }
    result.can_help = true;
    result.service = service.name;
    result.service_id = service.id;
    result.price_min = service.priceMin;
    result.price_max = service.priceMax;
    result.notes = `Price range for the visit and typical repair. The final price is confirmed on site before work starts. ${data.business.arrivalNote}`;
    return result;
  }

  /**
   * Turn what the visitor said about the day into a list of dates, or nothing for no filter.
   *
   * :param data: The loaded data.
   * :param preferred: "2026-12-20", "today", "tomorrow", "saturday", "weekend", or free text.
   * :param now: The current time.
   * :return: {dates: [...] or null, understood: boolean}.
   */
  static resolveDay(data, preferred, now = new Date()) {
    const today = RiverbendDesk.today(data, now);
    const text = String(preferred || "").trim().toLowerCase();
    if (!text || text === "any" || text === "anytime") {
      return {dates: null, understood: true};
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return {dates: [text], understood: true};
    }
    if (text === "today") {
      return {dates: [today.date], understood: true};
    }
    if (text === "tomorrow") {
      return {dates: [RiverbendDesk.addDays(today.date, 1)], understood: true};
    }
    const horizon = data.availability.daysAhead;
    const dates = [];
    for (let i = 0; i < horizon; i += 1) {
      dates.push(RiverbendDesk.addDays(today.date, i));
    }
    if (/weekend/.test(text)) {
      return {dates: dates.filter((d) => ["Saturday", "Sunday"].includes(RiverbendDesk.weekdayName(d))), understood: true};
    }
    if (/weekday/.test(text)) {
      return {dates: dates.filter((d) => !["Saturday", "Sunday"].includes(RiverbendDesk.weekdayName(d))), understood: true};
    }
    const named = RiverbendDesk.WEEKDAY_NAMES.find((name) => text.includes(name.toLowerCase()) || text.includes(name.slice(0, 3).toLowerCase()));
    if (named) {
      return {dates: dates.filter((d) => RiverbendDesk.weekdayName(d) === named), understood: true};
    }
    return {dates: null, understood: false};
  }

  /**
   * List the free arrival windows.
   *
   * :param data: The loaded data.
   * :param taken: Slot ids already booked.
   * :param args: {preferredDay?, timeOfDay?} where timeOfDay is "morning", "afternoon" or "any".
   * :param now: The current time.
   * :return: {today, slots: [{id, date, weekday, start, end}], notes}.
   */
  static freeSlots(data, taken, args = {}, now = new Date()) {
    const today = RiverbendDesk.today(data, now);
    const takenSet = new Set(taken || []);
    const wanted = RiverbendDesk.resolveDay(data, args.preferredDay, now);
    const part = String(args.timeOfDay || "any").toLowerCase();
    const slots = [];
    const lastMinute = today.minutes + data.availability.leadHours * 60;
    for (let i = 0; i < data.availability.daysAhead; i += 1) {
      const date = RiverbendDesk.addDays(today.date, i);
      if (wanted.dates && !wanted.dates.includes(date)) {
        continue;
      }
      const weekday = RiverbendDesk.WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
      for (const start of data.availability.weekly[weekday] || []) {
        const minutes = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
        if (i === 0 && minutes < lastMinute) {
          continue;
        }
        if (part === "morning" && minutes >= 12 * 60) {
          continue;
        }
        if (part === "afternoon" && minutes < 12 * 60) {
          continue;
        }
        const id = `${date}@${start}`;
        if (takenSet.has(id)) {
          continue;
        }
        const endMinutes = minutes + data.availability.windowHours * 60;
        const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
        slots.push({id, date, weekday: RiverbendDesk.weekdayName(date), start, end});
      }
    }
    const notes = [data.business.arrivalNote];
    if (!wanted.understood) {
      notes.push("The preferred day was not understood, so the next openings are shown.");
    }
    if (slots.length === 0) {
      notes.push("No free time matches. Try another day.");
    }
    return {
      today: today.date,
      today_weekday: today.weekday,
      slots: slots.slice(0, data.availability.maxResults),
      notes: notes.join(" "),
    };
  }

  /**
   * Check a booking request completely, changing nothing. Used by the page form, the
   * agent action, the bridge window and the booking API.
   *
   * :param data: The loaded data.
   * :param taken: Slot ids already booked.
   * :param booking: The request with slotId, serviceId, problem, zip and, when
   *   withContact is true, name, phone and address.
   * :param withContact: Whether to check the visitor's contact details too.
   * :param now: The current time.
   * :return: {ok: true} or {ok: false, reason, field, errors}, errors being by field name.
   */
  static checkBooking(data, taken, booking, withContact = true, now = new Date()) {
    const errors = {};
    const slotId = String(booking.slotId || "");
    const everySlot = RiverbendDesk.freeSlots(
      {...data, availability: {...data.availability, maxResults: 10000}}, taken, {}, now,
    ).slots;
    if (!everySlot.some((s) => s.id === slotId)) {
      errors.slotId = "That time is not free. Pick another time.";
    }
    if (!data.services.some((s) => s.id === booking.serviceId)) {
      errors.serviceId = "Choose one of our services.";
    }
    const problem = String(booking.problem || "").trim();
    if (problem.length < 3 || problem.length > 500) {
      errors.problem = "Describe the problem in 3 to 500 characters.";
    }
    const zip = RiverbendDesk.checkZip(data, booking.zip);
    if (!zip.ok) {
      errors.zip = zip.reason;
    }
    if (withContact) {
      const name = String(booking.name || "").trim();
      if (name.length < 2 || name.length > 80) {
        errors.name = "Enter your name (2 to 80 characters).";
      }
      const digits = String(booking.phone || "").replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15 || /[^\d\s()+.\-]/.test(String(booking.phone || ""))) {
        errors.phone = "Enter a phone number with at least 10 digits.";
      }
      const address = String(booking.address || "").trim();
      if (address.length < 5 || address.length > 120) {
        errors.address = "Enter the street address (5 to 120 characters).";
      }
    }
    const fields = Object.keys(errors);
    if (fields.length === 0) {
      return {ok: true};
    }
    return {ok: false, reason: errors[fields[0]], field: fields[0], errors};
  }

  /**
   * Describe a booking in plain lines for a review screen. It never includes more than
   * the visitor typed, and it is data, so tests can check it.
   *
   * :param data: The loaded data.
   * :param booking: The request.
   * :return: A list of lines.
   */
  static summaryLines(data, booking) {
    const service = data.services.find((s) => s.id === booking.serviceId);
    const [date, start] = String(booking.slotId).split("@");
    const endMinutes = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + data.availability.windowHours * 60;
    const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
    const when = `${RiverbendDesk.weekdayName(date)} ${date}, arrival window ${start} to ${end}`;
    return [
      `Business: ${data.business.name}`,
      `Service: ${service ? service.name : booking.serviceId}`,
      service ? `Price range: $${service.priceMin} to $${service.priceMax} (${data.business.currency}), confirmed on site` : "",
      `When: ${when}`,
      `ZIP: ${booking.zip}`,
      `Problem: ${String(booking.problem || "").trim()}`,
    ].filter(Boolean);
  }

  /**
   * Fetch the slot ids already booked, from this site's own API.
   *
   * :param siteBase: The site's base URL.
   * :return: A promise of the list of slot ids.
   * :raises Error: When the booking service cannot be reached. Free times are never
   *   shown from a failed read, so a visitor is not offered a time that may be taken.
   */
  static async fetchTaken(siteBase = new URL("../", import.meta.url)) {
    const response = await fetch(new URL("api/taken", siteBase), {cache: "no-store"});
    if (!response.ok) {
      throw new Error(`Could not read booked times: HTTP ${response.status}`);
    }
    const body = await response.json();
    if (!Array.isArray(body.taken)) {
      throw new Error("Booked times came back in an unexpected form.");
    }
    return body.taken;
  }

  /**
   * Send a booking to this site's own API. This is a write.
   *
   * :param booking: The checked request with contact details.
   * :param siteBase: The site's base URL.
   * :return: {ok: true, bookingId, ...} or {ok: false, reason, field}.
   * :raises Error: When the outcome is unknown (network failure, timeout, server error).
   *   The caller must report it as unknown and must not send the request again.
   */
  static async submitBooking(booking, siteBase = new URL("../", import.meta.url)) {
    const body = {...booking, requestId: booking.requestId || globalThis.crypto.randomUUID()};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await fetch(new URL("api/book", siteBase), {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      throw new Error(`The booking may or may not have been made: ${error.message}. Do not send it again; ask the business to confirm.`);
    } finally {
      clearTimeout(timer);
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (response.status >= 500 || !payload) {
      throw new Error(`The booking may or may not have been made (HTTP ${response.status}). Do not send it again.`);
    }
    if (!response.ok) {
      return {ok: false, reason: payload.reason || "The booking was refused.", field: payload.field};
    }
    return payload;
  }
}
