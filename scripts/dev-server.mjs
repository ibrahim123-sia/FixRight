// Local server for one FixRight site: static files, the CORS and CSP headers from the
// site's vercel.json, and the /api/*.js handlers (with an in-memory store, since no
// database is configured here).
//
// Usage: node scripts/dev-server.mjs <site folder> [--port 8081] [--host 127.0.0.1]
//        [--open-as localhost]
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

/**
 * Serves one site folder the way Vercel would, for local checks.
 */
class DevServer {
  /**
   * Read the options.
   *
   * :param argv: The command-line arguments after the script name.
   * :return: The folder and options.
   */
  static options(argv) {
    const opts = {dir: null, port: 8081, host: "127.0.0.1", openAs: null, replace: []};
    for (let i = 0; i < argv.length; i += 1) {
      if (argv[i] === "--port") {
        opts.port = Number(argv[++i]);
      } else if (argv[i] === "--host") {
        opts.host = argv[++i];
      } else if (argv[i] === "--replace") {
        // --replace https://prod.example=http://127.0.0.1:8081 changes that text in served JSON
        const [from, to] = argv[++i].split("=>");
        opts.replace.push([from, to]);
      } else if (argv[i] === "--open-as") {
        opts.openAs = argv[++i];
      } else {
        opts.dir = path.resolve(argv[i]);
      }
    }
    if (!opts.dir) {
      throw new Error("Usage: dev-server.mjs <site folder> [--port N]");
    }
    return opts;
  }

  /**
   * Turn vercel.json header rules into a list of {regex, headers}.
   *
   * :param dir: The site folder.
   * :return: A promise of the rules.
   */
  static async rules(dir) {
    try {
      const config = JSON.parse(await readFile(path.join(dir, "vercel.json"), "utf8"));
      return (config.headers || []).map((rule) => ({
        // Vercel sources are path-to-regexp patterns. The ones used here are simple.
        regex: new RegExp(`^${rule.source.replace(/\./g, "\\.").replace(/\\\.\(/g, "\\.(")}$`),
        headers: rule.headers,
      }));
    } catch {
      return [];
    }
  }

  /**
   * Read the simple path rewrites from vercel.json.
   *
   * :param dir: The site folder.
   * :return: A promise of [{from, to}].
   */
  static async rewrites(dir) {
    try {
      const config = JSON.parse(await readFile(path.join(dir, "vercel.json"), "utf8"));
      return (config.rewrites || []).map((r) => ({from: r.source, to: r.destination}));
    } catch {
      return [];
    }
  }

  /**
   * Handle one request.
   *
   * :param ctx: The folder, the header rules and the API module cache.
   * :param req: The request.
   * :param res: The response.
   */
  static async handle(ctx, req, res) {
    const url = new URL(req.url, "http://local");
    let pathname = decodeURIComponent(url.pathname);
    for (const rewrite of ctx.rewrites) {
      if (rewrite.from === pathname) {
        const target = new URL(rewrite.to, "http://local");
        pathname = target.pathname;
        req.url = rewrite.to;
      }
    }
    for (const rule of ctx.rules) {
      if (rule.regex.test(pathname)) {
        for (const header of rule.headers) {
          res.setHeader(header.key, header.value);
        }
      }
    }
    if (pathname.startsWith("/api/")) {
      return DevServer.api(ctx, pathname, req, res);
    }
    if (pathname.endsWith("/")) {
      pathname += "index.html";
    }
    const file = path.normalize(path.join(ctx.dir, pathname));
    if (!file.startsWith(ctx.dir)) {
      res.statusCode = 403;
      return res.end("Forbidden");
    }
    try {
      const info = await stat(file);
      if (!info.isFile()) {
        throw new Error("not a file");
      }
      res.setHeader("content-type", TYPES[path.extname(file)] || "application/octet-stream");
      res.setHeader("cache-control", "no-store");
      if (file.endsWith(".json") && ctx.replace.length) {
        let text = await readFile(file, "utf8");
        for (const [from, to] of ctx.replace) {
          text = text.split(from).join(to);
        }
        return res.end(text);
      }
      return res.end(await readFile(file));
    } catch {
      res.statusCode = 404;
      return res.end("Not found");
    }
  }

  /**
   * Run an API handler from the site's api folder.
   *
   * :param ctx: The folder.
   * :param pathname: The request path, such as /api/book.
   * :param req: The request.
   * :param res: The response.
   */
  static async api(ctx, pathname, req, res) {
    const name = pathname.slice("/api/".length);
    if (!/^[a-z][a-z0-9-]*$/.test(name)) {
      res.statusCode = 404;
      return res.end("Not found");
    }
    try {
      const module = await import(pathToFileURL(path.join(ctx.dir, "api", `${name}.js`)).href);
      return await module.default(req, res);
    } catch (error) {
      console.error(error);
      res.statusCode = error.code === "ERR_MODULE_NOT_FOUND" ? 404 : 500;
      return res.end(JSON.stringify({ok: false, reason: "API error"}));
    }
  }
}

const opts = DevServer.options(process.argv.slice(2));
const ctx = {dir: opts.dir, rules: await DevServer.rules(opts.dir), replace: opts.replace, rewrites: await DevServer.rewrites(opts.dir)};
createServer((req, res) => {
  DevServer.handle(ctx, req, res).catch((error) => {
    console.error(error);
    res.statusCode = 500;
    res.end("Server error");
  });
}).listen(opts.port, opts.host, () => {
  console.log(`Serving ${opts.dir} at http://${opts.openAs || opts.host}:${opts.port}/`);
});
