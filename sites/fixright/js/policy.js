// The caller-side privacy policy. Everything that leaves FixRight for a contractor site
// is checked here first: only named fields are allowed, and private details are refused.
// It is plain logic with no browser code, so Node tests can import it.

/**
 * Parses, checks and builds the two request shapes FixRight sends to contractor sites.
 */
export class Policy {
  /**
   * The only fields a quote request may carry. Deny by default: anything else is refused.
   */
  static QUOTE_FIELDS = ["trade", "problem", "zip", "day", "time"];

  /**
   * The only fields a booking request may carry. Name, phone and address are not here:
   * the visitor types them in the contractor's own window.
   */
  static BOOKING_FIELDS = ["slot_id", "service_id", "zip", "problem"];

  /**
   * What FixRight never sends to a contractor agent, shown to the visitor as withheld.
   */
  static WITHHELD = ["Your name", "Your phone number", "Your street address", "Your email", "Your AI key"];

  static TRADES = ["plumbing", "hvac", "electrical"];

  static TIMES = ["morning", "afternoon", "any"];

  /**
   * Patterns that look like private details inside free text.
   */
  static PRIVATE_PATTERNS = [
    {label: "an email address", test: /[^\s@]+@[^\s@]+\.[a-z]{2,}/i},
    {label: "a phone number", test: /(\+?\d[\s().-]*){10,}/},
    {label: "a street address", test: /\b\d{1,6}\s+[a-z0-9.' -]{2,30}\s+(street|st|avenue|ave|road|rd|lane|ln|drive|dr|boulevard|blvd|court|ct|way|place|pl)\b/i},
    {label: "an API key", test: /\b(gsk_|sk-|AIza|Bearer\s)[A-Za-z0-9_-]{8,}/},
  ];

  /**
   * Split a request into its kind and key=value fields.
   *
   * :param text: The request text, such as "QUOTE_REQUEST trade=plumbing; zip=75202".
   * :return: {kind: "quote" | "booking" | "other", fields, order}.
   */
  static parse(text) {
    const source = String(text || "").trim();
    const match = /^(QUOTE_REQUEST|BOOKING_REQUEST)\s+(.*)$/s.exec(source);
    if (!match) {
      return {kind: "other", fields: {}, order: []};
    }
    const fields = {};
    const order = [];
    // A field starts after a semicolon, so a value may hold commas and equals signs.
    for (const part of match[2].split(/;\s*(?=[a-z_]+=)/)) {
      const at = part.indexOf("=");
      if (at < 1) {
        order.push(part.trim());
        continue;
      }
      const key = part.slice(0, at).trim();
      fields[key] = part.slice(at + 1).trim().replace(/;$/, "");
      order.push(key);
    }
    return {kind: match[1] === "QUOTE_REQUEST" ? "quote" : "booking", fields, order};
  }

  /**
   * Check a request before it is sent to a contractor.
   *
   * :param text: The request text.
   * :return: {ok, kind, fields, shared, withheld, reason}. When ok is false, nothing is sent.
   */
  static check(text) {
    const parsed = Policy.parse(text);
    const result = {ok: false, kind: parsed.kind, fields: parsed.fields, shared: [], withheld: Policy.WITHHELD, reason: ""};
    if (parsed.kind === "other") {
      result.reason = "Only a quote request or a booking request may be sent to a contractor site. This request had another form, so it was blocked.";
      return result;
    }
    const allowed = parsed.kind === "quote" ? Policy.QUOTE_FIELDS : Policy.BOOKING_FIELDS;
    const unknown = parsed.order.filter((key) => !allowed.includes(key));
    if (unknown.length) {
      result.reason = `The request carried a field that is not allowed (${unknown[0]}). Only ${allowed.join(", ")} may be sent, so it was blocked.`;
      return result;
    }
    const missing = allowed.filter((key) => !(key in parsed.fields));
    if (missing.length) {
      result.reason = `The request is missing ${missing.join(", ")}, so it was not sent.`;
      return result;
    }
    for (const [key, value] of Object.entries(parsed.fields)) {
      for (const pattern of Policy.PRIVATE_PATTERNS) {
        if (pattern.test.test(value)) {
          result.reason = `The field ${key} contains ${pattern.label}. Private details are never sent to a contractor agent, so the request was blocked.`;
          return result;
        }
      }
    }
    const f = parsed.fields;
    const problem = f.problem.length >= 3 && f.problem.length <= 200;
    const zip = /^\d{5}$/.test(f.zip);
    if (!problem || !zip) {
      result.reason = !zip ? "The ZIP code must be 5 digits." : "The problem summary must be 3 to 200 characters.";
      return result;
    }
    if (parsed.kind === "quote") {
      if (!Policy.TRADES.includes(f.trade)) {
        result.reason = `The trade must be one of ${Policy.TRADES.join(", ")}.`;
        return result;
      }
      if (!Policy.TIMES.includes(f.time) || f.day.length < 1 || f.day.length > 30) {
        result.reason = "The day and time of day are not in a form that can be sent.";
        return result;
      }
    } else if (!/^\d{4}-\d{2}-\d{2}@\d{2}:\d{2}$/.test(f.slot_id) || !/^[a-z0-9-]{2,40}$/.test(f.service_id)) {
      result.reason = "The slot or service id is not in a form that can be sent.";
      return result;
    }
    result.ok = true;
    result.shared = allowed.map((key) => ({name: key, value: parsed.fields[key]}));
    return result;
  }

  /**
   * Build a booking request from a chosen slot.
   *
   * :param slot: {slot_id, service_id, zip, problem}.
   * :return: The request text.
   */
  static bookingText(slot) {
    return `BOOKING_REQUEST slot_id=${slot.slot_id}; service_id=${slot.service_id}; zip=${slot.zip}; problem=${slot.problem}`;
  }

  /**
   * Keep only the private-context fields a rule names. Everything else is dropped.
   *
   * :param slyData: The private context.
   * :param allowed: The names a network allows to cross, as a list.
   * :return: The allowed subset.
   */
  static filterPrivate(slyData, allowed) {
    const out = {};
    for (const key of Array.isArray(allowed) ? allowed : []) {
      if (slyData && Object.hasOwn(slyData, key)) {
        out[key] = slyData[key];
      }
    }
    return out;
  }

  /**
   * Read one quote answer a contractor gave. The answer is untrusted text, so every field
   * is checked, and a reply that cannot be read is reported as unusable.
   *
   * :param text: The contractor's answer, a JSON object possibly inside other text.
   * :return: {ok: true, quote} or {ok: false, reason}.
   */
  static readQuote(text) {
    const data = Policy.extractJson(text);
    if (!data || typeof data !== "object") {
      return {ok: false, reason: "The contractor's answer was not in the expected form."};
    }
    const num = (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 100000 ? value : null);
    const str = (value, max = 300) => (typeof value === "string" ? value.slice(0, max) : "");
    const slots = Array.isArray(data.slots) ? data.slots.slice(0, 8).filter((slot) =>
      slot && /^\d{4}-\d{2}-\d{2}@\d{2}:\d{2}$/.test(String(slot.id)) && /^\d{2}:\d{2}$/.test(String(slot.start)) && /^\d{2}:\d{2}$/.test(String(slot.end))
    ).map((slot) => ({id: slot.id, date: str(slot.date, 10), weekday: str(slot.weekday, 12), start: slot.start, end: slot.end})) : [];
    const quote = {
      canHelp: data.can_help === true,
      service: str(data.service, 80),
      serviceId: /^[a-z0-9-]{2,40}$/.test(String(data.service_id)) ? data.service_id : "",
      priceMin: num(data.price_min),
      priceMax: num(data.price_max),
      currency: str(data.currency, 3) || "USD",
      slots,
      slotsStatus: slots.length ? "ok" : (data.slots_status === "none" ? "none" : "unavailable"),
      safetyAlert: str(data.safety_alert, 400),
      notes: str(data.notes, 400),
    };
    if (quote.canHelp && (quote.priceMin === null || quote.priceMax === null || !quote.serviceId)) {
      return {ok: false, reason: "The contractor said it can help but gave no usable price range."};
    }
    return {ok: true, quote};
  }

  /**
   * Read a booking answer. A booking counts as made only with a valid booking id.
   *
   * :param text: The contractor's answer.
   * :return: {booked, bookingId, summary, reason}.
   */
  static readBooking(text) {
    const data = Policy.extractJson(text);
    if (!data || typeof data !== "object") {
      return {booked: false, bookingId: "", summary: [], reason: "The contractor's answer was not in the expected form, so the booking is not confirmed."};
    }
    const id = String(data.booking_id || "");
    const booked = data.booked === true && /^[A-Z]{2}-[A-Z0-9]{6}$/.test(id);
    return {
      booked,
      bookingId: booked ? id : "",
      summary: Array.isArray(data.summary) ? data.summary.slice(0, 8).map((line) => String(line).slice(0, 200)) : [],
      reason: booked ? "" : String(data.reason || "The booking was not confirmed.").slice(0, 300),
    };
  }

  /**
   * Find the first JSON object inside a text.
   *
   * :param text: The text.
   * :return: The parsed object, or null.
   */
  static extractJson(text) {
    const source = String(text || "");
    for (let start = source.indexOf("{"); start !== -1; start = source.indexOf("{", start + 1)) {
      let depth = 0;
      let inString = false;
      for (let i = start; i < source.length; i += 1) {
        const ch = source[i];
        if (inString) {
          if (ch === "\\") {
            i += 1;
          } else if (ch === '"') {
            inString = false;
          }
        } else if (ch === '"') {
          inString = true;
        } else if (ch === "{") {
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            try {
              return JSON.parse(source.slice(start, i + 1));
            } catch {
              break;
            }
          }
        }
      }
    }
    return null;
  }
}
