// A request audit for the conformance page. It wraps window.fetch to note every request
// the page makes: where it went, whether it carried an Authorization header, and whether
// the URL, headers or body held the visitor's key or a private value. It never stores the
// key or any request body, only yes/no answers.

/**
 * Notes outgoing requests, without keeping their contents.
 */
export class Audit {
  constructor() {
    this.entries = [];
    this.secrets = [];
    this.installed = false;
  }

  /**
   * Values that must never appear in a request to another site. They are only compared,
   * never stored in the log.
   *
   * :param values: Strings, such as the visitor's key or a private name.
   */
  watch(values) {
    this.secrets = values.filter((v) => typeof v === "string" && v.length >= 4);
  }

  /**
   * Start noting requests.
   */
  install() {
    if (this.installed) {
      return;
    }
    this.installed = true;
    const original = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      this.note(input, init);
      return original(input, init);
    };
  }

  /**
   * Note one request.
   *
   * :param input: The URL or Request.
   * :param init: The fetch options.
   */
  note(input, init) {
    let url;
    try {
      url = new URL(typeof input === "string" ? input : input.url, location.href);
    } catch {
      return;
    }
    const headers = new Headers(init.headers || (typeof input === "object" && input.headers) || {});
    const body = typeof init.body === "string" ? init.body : "";
    const text = `${url.href}\n${[...headers.entries()].map(([k, v]) => `${k}:${v}`).join("\n")}\n${body}`;
    this.entries.push({
      method: (init.method || "GET").toUpperCase(),
      origin: url.origin,
      path: url.pathname,
      sameOrigin: url.origin === location.origin,
      hasAuthorization: headers.has("authorization"),
      hasSecret: this.secrets.some((s) => text.includes(s)),
      bodyBytes: body.length,
    });
  }

  /**
   * Summarize requests that went to other origins, except the named router origins.
   *
   * :param routerOrigins: Origins that legitimately receive model calls.
   * :return: {checked, leaks, rows}.
   */
  summary(routerOrigins = []) {
    const peers = this.entries.filter((e) => !e.sameOrigin && !routerOrigins.includes(e.origin));
    const leaks = peers.filter((e) => e.hasAuthorization || e.hasSecret);
    return {checked: peers.length, leaks: leaks.length, rows: peers};
  }
}
