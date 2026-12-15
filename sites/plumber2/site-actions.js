// Registers Riverbend Plumbing & Drain's operations with the agent runtime for the visitor on
// this site's own page. agent-manifest.json loads this module through "actions.module".
// Business rules live in js/desk.js; these actions only wrap it.
import { RiverbendDesk } from "./js/desk.js";

/**
 * Describes the business's operations as actions the agents can call.
 */
class SiteActions {
  static data = null;

  /**
   * Load the data files once.
   *
   * :return: A promise of the loaded data.
   */
  static async loadOnce() {
    SiteActions.data = SiteActions.data || await RiverbendDesk.loadData();
    return SiteActions.data;
  }

  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.servicesAction());
    actions.register(SiteActions.priceAction());
    actions.register(SiteActions.slotsAction());
    actions.register(SiteActions.bookingAction());
  }

  /**
   * Describe the read of the service list.
   *
   * :return: The action definition.
   */
  static servicesAction() {
    return {
      name: "get_services",
      description: "List the services with their price ranges, the service area, opening hours and phone number. Changes nothing. Call it to answer what the business offers.",
      effect: "read",
      inputSchema: {type: "object", properties: {}, additionalProperties: false},
      execute: async () => RiverbendDesk.listServices(await SiteActions.loadOnce()),
    };
  }

  /**
   * Describe the read of a price range for a problem.
   *
   * :return: The action definition.
   */
  static priceAction() {
    return {
      name: "get_price_range",
      description: "Check whether the business handles a problem and give its price range from the price list. Returns can_help, service, price_min, price_max, currency, notes, and a reason when it cannot help, for example when the ZIP code is outside the service area. Includes safety_alert when the problem sounds dangerous: repeat that to the visitor first. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["problem", "zip"],
        properties: {
          problem: {type: "string", minLength: 3, maxLength: 500, description: "The problem in plain words, as the visitor said it. No name, phone or address."},
          zip: {type: "string", minLength: 5, maxLength: 5, description: "The 5-digit ZIP code of the job."},
          serviceId: {type: "string", maxLength: 40, description: "Optional service id from get_services, only to override the automatic match."},
        },
      },
      execute: async (args) => RiverbendDesk.quote(await SiteActions.loadOnce(), args),
    };
  }

  /**
   * Describe the read of free arrival windows.
   *
   * :return: The action definition.
   */
  static slotsAction() {
    return {
      name: "get_free_slots",
      description: "List the free arrival windows from the business calendar, up to 8, with today's date and weekday. Pass the visitor's preferred day as they said it, such as Saturday, tomorrow or 2026-12-20, and morning or afternoon if they said so. Each slot id is what a booking needs. Changes nothing. Slots are two-hour arrival windows, never exact arrival times.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          preferredDay: {type: "string", maxLength: 40, description: "Day as the visitor said it, such as Saturday, tomorrow, weekend, or a date like 2026-12-20. Leave out for the next openings."},
          timeOfDay: {type: "string", enum: ["morning", "afternoon", "any"], description: "Morning is before noon. Use any if not said."},
        },
      },
      execute: async (args) => RiverbendDesk.freeSlots(await SiteActions.loadOnce(), await RiverbendDesk.fetchTaken(), args),
    };
  }

  /**
   * Describe the irreversible booking on this site's own page.
   *
   * :return: The action definition.
   */
  static bookingAction() {
    return {
      name: "create_booking",
      description: "Book a free arrival window with this business. Call it only when the visitor asks to book. First ask the visitor for the service, the problem, the ZIP code, their name, phone number and street address. In the turn you call it, call get_free_slots first and use the slot id from its result. The browser asks the visitor to confirm. Returns the booking id, or ok false with the reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slotId", "serviceId", "problem", "zip", "name", "phone", "address"],
        properties: {
          slotId: {type: "string", maxLength: 20, description: "Slot id from get_free_slots, such as 2026-12-20@10:00."},
          serviceId: {type: "string", maxLength: 40, description: "Service id from get_services or get_price_range."},
          problem: {type: "string", maxLength: 500, description: "The problem in plain words."},
          zip: {type: "string", maxLength: 5, description: "The 5-digit ZIP code of the job."},
          name: {type: "string", maxLength: 80, description: "The visitor's full name, as they gave it."},
          phone: {type: "string", maxLength: 30, description: "The visitor's phone number."},
          address: {type: "string", maxLength: 120, description: "The street address of the job."},
        },
      },
      execute: SiteActions.book,
    };
  }

  /**
   * Check and send a booking through the same functions the page form uses.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The receipt, or {ok: false, reason, field} when the site refuses.
   * :raises Error: When the outcome is unknown. The runtime reports "unknown" and the
   *   agent must not retry.
   */
  static async book(args) {
    const data = await SiteActions.loadOnce();
    const taken = await RiverbendDesk.fetchTaken();
    const check = RiverbendDesk.checkBooking(data, taken, args, true);
    if (!check.ok) {
      return {ok: false, reason: check.reason, field: check.field};
    }
    return RiverbendDesk.submitBooking(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
