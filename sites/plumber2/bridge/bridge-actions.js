// The actions this site shares with other agent sites, through its action bridge.
// A calling site's agents get the three public reads below, and one booking write that
// opens in a window on this site, where the visitor types their own details.
// Nothing here can see the page or what a visitor did on it.
import { RiverbendDesk } from "../js/desk.js";
import { WriteWindow } from "./write-window.js";

/**
 * Shares the business's public reads and its booking write with calling sites.
 */
class BridgeActions {
  /**
   * Every site on the web, for reads that return only what the public page shows:
   * services, prices, opening hours and free times.
   */
  static EVERY_SITE = ["*"];

  static data = null;

  /**
   * Load the data files once.
   *
   * :return: A promise of the loaded data.
   */
  static async loadOnce() {
    BridgeActions.data = BridgeActions.data || await RiverbendDesk.loadData();
    return BridgeActions.data;
  }

  /**
   * Register the shared reads and the booking write.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.servicesAction());
    actions.register(BridgeActions.priceAction());
    actions.register(BridgeActions.slotsAction());
    actions.register(WriteWindow.definition());
  }

  /**
   * Describe the shared service list.
   *
   * :return: The action definition.
   */
  static servicesAction() {
    return {
      name: "get_services",
      description: "List the services with their price ranges, the service area, opening hours and phone number. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {type: "object", properties: {}, additionalProperties: false},
      execute: async () => RiverbendDesk.listServices(await BridgeActions.loadOnce()),
    };
  }

  /**
   * Describe the shared price check.
   *
   * :return: The action definition.
   */
  static priceAction() {
    return {
      name: "get_price_range",
      description: "Check whether the business handles a problem and give its price range from the price list. Returns can_help, service, price_min, price_max, currency, notes, and a reason when it cannot help, for example when the ZIP code is outside the service area. Includes safety_alert when the problem sounds dangerous. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["problem", "zip"],
        properties: {
          problem: {type: "string", minLength: 3, maxLength: 500, description: "A short summary of the problem. No name, phone or address."},
          zip: {type: "string", minLength: 5, maxLength: 5, description: "The 5-digit ZIP code of the job."},
          serviceId: {type: "string", maxLength: 40, description: "Optional service id from get_services."},
        },
      },
      execute: async (args) => RiverbendDesk.quote(await BridgeActions.loadOnce(), args),
    };
  }

  /**
   * Describe the shared free-times read.
   *
   * :return: The action definition.
   */
  static slotsAction() {
    return {
      name: "get_free_slots",
      description: "List the free arrival windows, up to 8, with today's date. Pass the preferred day as the visitor said it, such as Saturday or tomorrow, and morning or afternoon. Each slot id is what a booking needs. Changes nothing. Slots are two-hour arrival windows, never exact arrival times.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          preferredDay: {type: "string", maxLength: 40, description: "Day as the visitor said it. Leave out for the next openings."},
          timeOfDay: {type: "string", enum: ["morning", "afternoon", "any"], description: "Morning is before noon. Use any if not said."},
        },
      },
      execute: async (args) => RiverbendDesk.freeSlots(await BridgeActions.loadOnce(), await RiverbendDesk.fetchTaken(), args),
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
