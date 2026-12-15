// What the visitor chose about contractor sites, kept only in this browser.
// links.json is the publisher's default list and is never changed from here.

/**
 * Blocked sites and contractors the visitor added.
 */
export class Prefs {
  static KEY = "fixright-prefs-v1";

  /**
   * The slots for contractors the visitor adds. They are named in the network file.
   */
  static CUSTOM_SLOTS = ["custom_1", "custom_2"];

  /**
   * Read the saved choices.
   *
   * :return: {blocked: [hosts], custom: {slot: {url, label, trade}}}.
   */
  static load() {
    try {
      const data = JSON.parse(localStorage.getItem(Prefs.KEY) || "{}");
      return {
        blocked: Array.isArray(data.blocked) ? data.blocked.filter((h) => typeof h === "string") : [],
        custom: data.custom && typeof data.custom === "object" ? data.custom : {},
      };
    } catch {
      return {blocked: [], custom: {}};
    }
  }

  /**
   * Save the choices.
   *
   * :param prefs: The choices.
   */
  static save(prefs) {
    try {
      localStorage.setItem(Prefs.KEY, JSON.stringify(prefs));
    } catch {
      // Private windows may refuse storage; the choice then lasts only for this page.
    }
  }

  /**
   * Tell whether a host is blocked.
   *
   * :param host: The host, such as "fixright-hvac.vercel.app".
   * :return: True when blocked.
   */
  static isBlocked(host) {
    return Prefs.load().blocked.includes(host);
  }

  /**
   * Block or unblock a host.
   *
   * :param host: The host.
   * :param blocked: True to block.
   */
  static setBlocked(host, blocked) {
    const prefs = Prefs.load();
    prefs.blocked = prefs.blocked.filter((h) => h !== host);
    if (blocked) {
      prefs.blocked.push(host);
    }
    Prefs.save(prefs);
  }

  /**
   * Store a contractor the visitor added.
   *
   * :param slot: custom_1 or custom_2.
   * :param entry: {url, label, trade}.
   */
  static setCustom(slot, entry) {
    const prefs = Prefs.load();
    prefs.custom[slot] = entry;
    Prefs.save(prefs);
  }

  /**
   * Remove an added contractor.
   *
   * :param slot: custom_1 or custom_2.
   */
  static removeCustom(slot) {
    const prefs = Prefs.load();
    delete prefs.custom[slot];
    Prefs.save(prefs);
  }

  /**
   * Check that a URL names a contractor network: https (or loopback http), and the last
   * path segment is the network name.
   *
   * :param text: The URL the visitor typed.
   * :return: {ok, url, origin, name, reason}.
   */
  static parseNetworkUrl(text) {
    let url;
    try {
      url = new URL(String(text || "").trim());
    } catch {
      return {ok: false, reason: "Enter a full address, such as https://example.com/network_name."};
    }
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
      return {ok: false, reason: "Only https addresses are allowed (http works only on this computer)."};
    }
    if (url.username || url.password || url.search || url.hash) {
      return {ok: false, reason: "Use the plain network address, with no login, query or fragment."};
    }
    const parts = url.pathname.split("/").filter(Boolean);
    const name = parts[parts.length - 1] || "";
    if (!/^[A-Za-z0-9_-]{2,80}$/.test(name)) {
      return {ok: false, reason: "The last part of the address must be the network name, such as /copper_pipe_plumbing."};
    }
    return {ok: true, url: `${url.origin}${url.pathname.replace(/\/$/, "")}`, origin: url.origin, name};
  }
}
