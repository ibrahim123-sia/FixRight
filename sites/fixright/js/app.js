// FixRight's home page: boots the browser runtime, and wires the consent gate, the trace
// panel and the quote cards to it. The runtime itself is copied unchanged from the
// agentify-website skill.
import { Consent } from "./consent.js";
import { el } from "./dom.js";
import { Policy } from "./policy.js";
import { Prefs } from "./prefs.js";
import { QuoteBoard } from "./quotes.js";
import { TracePanel } from "./trace-panel.js";

/**
 * Starts the page and connects its parts.
 */
class App {
  static NETWORK = "fixright_concierge";

  /**
   * Boot everything. A failure is shown in the status line, and the page stays readable.
   */
  static async start() {
    const status = document.querySelector("#assistant-status");
    App.panel = new TracePanel(document.querySelector("#trace-list"));
    document.querySelector("#trace-clear").addEventListener("click", () => App.panel.clear());
    App.consent = new Consent(App.showError, (n) => App.panel.add(n.kind, n.text));
    try {
      const siteBase = new URL("./", import.meta.url).href.replace(/js\/$/, "");
      const {boot} = await import("../runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      App.engine = booted.engine;
      await App.wire(booted.engine, booted.trace || booted.engine.trace);
      status.textContent = App.statusText(booted.engine);
      return booted.engine;
    } catch (error) {
      status.textContent = "FixRight could not start. Reload the page, or check your connection.";
      App.showError(`FixRight could not start: ${error.message}`);
      console.error("FixRight startup failed", error);
      return null;
    }
  }

  /**
   * Say how the chat is paid for, for the status line.
   *
   * :param engine: The runtime engine.
   * :return: The sentence.
   */
  static statusText(engine) {
    if (engine.publisherFundedLLM) {
      return "Ready. Chat uses FixRight's free router, with a daily limit. You can add your own key in settings below the chat.";
    }
    if (engine.mockLLM || !engine.byokKey) {
      return "Add your AI key in the settings below the chat to start.";
    }
    return "Ready. Chat uses your own key, which stays in this browser.";
  }

  /**
   * Connect the runtime's hooks to this page.
   *
   * :param engine: The runtime engine.
   * :param trace: The runtime's trace bus.
   */
  static async wire(engine, trace) {
    App.board = new QuoteBoard({
      list: document.querySelector("#quote-list"),
      result: document.querySelector("#booking-result"),
      consent: App.consent,
      send: App.send,
      toolFor: App.toolFor,
    });
    App.consent.tradeOf = (name) => {
      if (/^plumber/.test(name)) {
        return "plumbing";
      }
      if (/^hvac/.test(name)) {
        return "hvac";
      }
      if (/^electrician/.test(name)) {
        return "electrical";
      }
      return Prefs.load().custom[name]?.trade || "";
    };
    App.consent.labelOf = (name) => engine.top.network.linkLabels[name] || name;
    App.consent.onMissing = (host, label, reason) => App.board.missing(host, label, reason);
    App.panel.attach(trace);
    // The consent gate answers every question about contacting a contractor.
    engine.onConsent = (info) => App.consent.ask(info);
    // An empty link slot means the visitor added no contractor there: nothing to ask.
    engine.onLinkRequired = async () => null;
    await App.applyCustomContractors(engine);
    App.wrapRemote(engine);
    App.wrapTurns(engine);
    App.watchRouter();
    for (const chip of document.querySelectorAll(".chip")) {
      chip.addEventListener("click", () => App.send(chip.dataset.text));
    }
  }

  /**
   * Bind the contractors the visitor added to their slots, in this browser only. The
   * published links.json is not touched.
   *
   * :param engine: The runtime engine.
   */
  static async applyCustomContractors(engine) {
    const network = engine.top.network;
    for (const [slot, entry] of Object.entries(Prefs.load().custom)) {
      if (Prefs.CUSTOM_SLOTS.includes(slot) && entry.url) {
        network.setLink(slot, entry.url);
        network.linkLabels[slot] = entry.label || slot;
        engine.runtimeAllowedPeers.add(new URL(entry.url).origin);
      }
    }
  }

  /**
   * Which tool name reaches a contractor host.
   *
   * :param host: The contractor's host.
   * :return: The tool name, or "".
   */
  static toolFor(host) {
    const links = App.engine.top.network.links;
    for (const [slot, url] of Object.entries(links)) {
      try {
        if (new URL(url).host === host) {
          return slot;
        }
      } catch {
        // Skip a value that is not a URL.
      }
    }
    return "";
  }

  /**
   * Watch each contractor session, so its full answer reaches the quote cards. The session
   * object is the runtime's own; only its invoke method is observed.
   *
   * :param engine: The runtime engine.
   */
  static wrapRemote(engine) {
    const original = engine.resolveRemote.bind(engine);
    engine.resolveRemote = async (...args) => {
      const session = await original(...args);
      if (!session.fixrightWatched) {
        session.fixrightWatched = true;
        const invoke = session.invoke.bind(session);
        const host = new URL(session.base).host;
        const url = `${session.base.replace(/\/$/, "")}/${session.network.name}`;
        const label = session.network.config?.metadata?.brand || session.brand || host;
        session.invoke = async (request, opts) => {
          const requestText = request?.user_message?.text || "";
          try {
            const out = await invoke(request, opts);
            App.board.take({host, label: App.labelFor(host, label), url, requestText, text: out.result.text});
            return out;
          } catch (error) {
            App.board.take({host, label: App.labelFor(host, label), url, requestText, error: error.message});
            throw error;
          }
        };
      }
      return session;
    };
  }

  /**
   * The name to show for a host: the published link label, else the site's brand.
   *
   * :param host: The contractor host.
   * :param fallback: The brand name.
   * :return: The name.
   */
  static labelFor(host, fallback) {
    const tool = App.toolFor(host);
    return (tool && App.engine.top.network.linkLabels[tool]) || String(fallback).replace(/ Assistant$/, "");
  }

  /**
   * Add a short context line to each message the model reads, and start a new round of
   * quote cards for each new problem.
   *
   * :param engine: The runtime engine.
   */
  static wrapTurns(engine) {
    const original = engine.runTurn.bind(engine);
    engine.runTurn = (userText, options) => {
      if (!/^BOOK /.test(userText)) {
        App.board.reset();
        App.board.consentNotes = [];
      }
      const turn = original(`${userText}${App.contextLine(engine)}`, options);
      turn.then(
        (result) => {
          if (!/^BOOK /.test(userText)) {
            App.board.finish(result?.text || "");
          }
        },
        (error) => {
          if (!/^BOOK /.test(userText)) {
            App.board.finish("", error.message);
          }
          App.maybeRouterBanner(error.message);
        },
      );
      return turn;
    };
  }

  /**
   * Tell the model, in one line, which contractors the visitor blocked or added.
   *
   * :param engine: The runtime engine.
   * :return: The line, or "".
   */
  static contextLine(engine) {
    const prefs = Prefs.load();
    const parts = [];
    const links = engine.top.network.links;
    const blocked = Object.entries(links).filter(([, url]) => prefs.blocked.includes(safeHost(url))).map(([slot]) => slot);
    if (blocked.length) {
      parts.push(`blocked contractors: ${blocked.join(", ")}`);
    }
    const added = Object.entries(prefs.custom).filter(([slot, e]) => Prefs.CUSTOM_SLOTS.includes(slot) && e.url && !prefs.blocked.includes(safeHost(e.url)));
    if (added.length) {
      parts.push(`added contractors: ${added.map(([slot, e]) => `${slot} (trade: ${e.trade})`).join(", ")}`);
    }
    return parts.length ? `\n[Page context: ${parts.join("; ")}.]` : "";
  }

  /**
   * Watch the chat for the free router's "allowance used up" messages, and show a button to
   * add the visitor's own key. The router sends these as plain text; the page never reads
   * or sends a key itself.
   */
  static watchRouter() {
    const messages = document.querySelector("#ns-msgs");
    if (!messages) {
      return;
    }
    new MutationObserver(() => App.maybeRouterBanner(messages.innerText.slice(-1500))).observe(messages, {childList: true, subtree: true, characterData: true});
    document.querySelector("#router-key-button").addEventListener("click", App.openKeySettings);
  }

  /**
   * Show the add-your-own-key banner when a message says the free router is out.
   *
   * :param text: A chat message or error text.
   */
  static maybeRouterBanner(text) {
    if (/free allowance|free router|allowance .* used up|too many requests|reached its limit|HTTP 429/i.test(String(text))) {
      document.querySelector("#router-banner").hidden = false;
    }
  }

  /**
   * Open the key settings under the chat and focus the key field.
   */
  static openKeySettings() {
    const slot = document.querySelector('[data-ns-slot="settings"]');
    for (const details of slot.querySelectorAll("details")) {
      details.open = true;
    }
    slot.scrollIntoView({behavior: "smooth", block: "center"});
    document.querySelector("#ns-key")?.focus({preventScroll: true});
  }

  /**
   * Put text in the chat box and send it, as if the visitor typed it.
   *
   * :param text: The message.
   */
  static send(text) {
    const input = document.querySelector("#ns-input");
    const button = document.querySelector("#ns-send");
    if (!input || !button) {
      App.showError("The chat is not ready yet.");
      return;
    }
    input.value = text;
    input.dispatchEvent(new Event("input", {bubbles: true}));
    button.click();
  }

  /**
   * Show an error where the visitor will see it, and keep it for screen readers.
   *
   * :param message: The error.
   */
  static showError(message) {
    const box = document.querySelector("#errors");
    box.append(el("p", {class: "err"}, message));
    while (box.children.length > 4) {
      box.firstChild.remove();
    }
  }
}

/**
 * Get a URL's host, or "".
 *
 * :param url: The URL.
 * :return: The host.
 */
function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

App.start();
// Exposed for the conformance page and tests in the same origin.
window.__fixright = {App, Policy};
