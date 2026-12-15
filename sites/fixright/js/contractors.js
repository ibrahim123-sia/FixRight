// The Contractors page: the linked sites, a block switch per site, and adding a site of the
// visitor's own. Nothing here contacts a contractor except the explicit "Check and add".
import { el, modal } from "./dom.js";
import { Prefs } from "./prefs.js";

/**
 * Draws the list and handles the add form.
 */
class Contractors {
  static NETWORK = "fixright_concierge";

  /**
   * Load links.json from this site and draw the page.
   */
  static async start() {
    let links = {};
    try {
      const doc = await (await fetch("links.json", {cache: "no-store"})).json();
      links = doc.networks?.[Contractors.NETWORK] || {};
    } catch (error) {
      Contractors.error(`links.json could not be read: ${error.message}`);
    }
    Contractors.links = links;
    Contractors.draw();
    document.querySelector("#add-form").addEventListener("submit", Contractors.add);
  }

  /**
   * Draw both lists.
   */
  static draw() {
    const linked = document.querySelector("#linked");
    linked.replaceChildren(...Object.entries(Contractors.links).map(([slot, url]) => Contractors.card(slot, url, null)));
    const prefs = Prefs.load();
    const added = document.querySelector("#added");
    const items = Object.entries(prefs.custom);
    added.replaceChildren(...(items.length
      ? items.map(([slot, entry]) => Contractors.card(slot, entry.url, entry))
      : [el("p", {class: "hint"}, "None yet.")]));
  }

  /**
   * Make one contractor card.
   *
   * :param slot: The link name, such as plumber or custom_1.
   * :param url: The network address.
   * :param entry: The saved entry for an added contractor, else null.
   * :return: The card.
   */
  static card(slot, url, entry) {
    const host = new URL(url).host;
    const id = `block-${slot}`;
    const blocked = Prefs.isBlocked(host);
    const box = el("input", {type: "checkbox", id, checked: blocked, on: {change: (e) => {
      Prefs.setBlocked(host, e.target.checked);
      Contractors.draw();
    }}});
    return el("article", {class: "card"},
      el("h3", {style: "margin:0 0 2px"}, entry?.label || slot),
      el("p", {class: "hint", style: "margin:0 0 8px"}, host),
      el("p", {class: "hint"}, `Network: ${url}`),
      entry ? el("p", {class: "hint"}, `Trade: ${entry.trade}`) : null,
      el("div", {class: "field", style: "grid-template-columns:auto 1fr;align-items:center;gap:8px"}, box,
        el("label", {for: id}, blocked ? "Blocked: FixRight will not contact this site" : "Block this site")),
      el("p", {class: "hint"}, blocked ? "Unblock it to ask it again. Each time, you still approve the contact." : "You approve each contact before anything is sent."),
      entry ? el("button", {type: "button", class: "secondary small", on: {click: () => {
        Prefs.removeCustom(slot);
        Contractors.draw();
      }}}, "Remove") : null);
  }

  /**
   * Show a message at the top of the page.
   *
   * :param message: The text.
   */
  static error(message) {
    document.querySelector("#errors").append(el("p", {class: "err"}, message));
  }

  /**
   * Check a typed address, ask the visitor, and read the site's published manifest.
   *
   * :param event: The submit event.
   */
  static async add(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const status = document.querySelector("#add-status");
    const fieldError = document.querySelector("#url-error");
    const say = (text, kind) => {
      status.textContent = text;
      status.className = `status ${kind || ""}`.trim();
      status.hidden = !text;
    };
    fieldError.hidden = true;
    const parsed = Prefs.parseNetworkUrl(form.elements.url.value);
    if (!parsed.ok) {
      fieldError.textContent = parsed.reason;
      fieldError.hidden = false;
      return;
    }
    const prefs = Prefs.load();
    const slot = Prefs.CUSTOM_SLOTS.find((s) => !prefs.custom[s]);
    if (!slot) {
      say("You can add up to two contractors. Remove one first.", "bad");
      return;
    }
    const known = [...Object.values(Contractors.links), ...Object.values(prefs.custom).map((c) => c.url)];
    if (known.includes(parsed.url)) {
      say("That contractor is already in the list.", "bad");
      return;
    }
    const host = new URL(parsed.url).host;
    const choice = await modal((done) => [
      el("h2", {}, "Check this site?"),
      el("p", {class: "origin"}, host),
      el("p", {}, "FixRight will read its public agent-manifest.json to confirm that it publishes a network with exactly this name. No details about you or your repair are sent. Nothing is run."),
      el("div", {class: "btns"},
        el("button", {type: "button", on: {click: () => done("yes")}}, "Check the site"),
        el("button", {type: "button", class: "secondary", on: {click: () => done("no")}}, "Cancel")),
    ], "Check this site");
    if (choice !== "yes") {
      say("Nothing was contacted.", "");
      return;
    }
    say(`Reading ${host}...`, "");
    try {
      const response = await fetch(`${parsed.url.slice(0, parsed.url.length - parsed.name.length)}agent-manifest.json`, {cache: "no-store", credentials: "omit"});
      if (!response.ok) {
        throw new Error(`the site answered HTTP ${response.status}`);
      }
      const manifest = await response.json();
      const entry = (manifest.networks || []).find((n) => n.name === parsed.name);
      if (!entry) {
        throw new Error(`it publishes no network named "${parsed.name}" (FixRight never picks a different one)`);
      }
      Prefs.setCustom(slot, {url: parsed.url, label: String(manifest.brand || host).replace(/ Assistant$/, "").slice(0, 60), trade: form.elements.trade.value});
      say(`Added ${manifest.brand || host}. It is used for ${form.elements.trade.value} questions. You approve each contact.`, "ok");
      form.reset();
      Contractors.draw();
    } catch (error) {
      say(`Not added: ${error.message}. If the site is online, it may not allow other websites to read its manifest (CORS).`, "bad");
    }
  }
}

Contractors.start();
