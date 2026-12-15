// Shared helpers for the API handlers: loading the data files on the server, reading a
// JSON body, and sending JSON.
import { readFileSync } from "node:fs";
import { RiverbendDesk } from "../js/desk.js";

/**
 * Server-side helpers for the booking API.
 */
export class Api {
  static data = null;

  /**
   * Read the data files from disk once. The same files the browser fetches.
   *
   * :return: The data in the shape RiverbendDesk expects.
   */
  static loadData() {
    if (!Api.data) {
      const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));
      Api.data = {
        business: read("business.json"),
        services: read("services.json").services,
        availability: read("availability.json"),
      };
    }
    return Api.data;
  }

  /**
   * Read a request's JSON body, refusing anything over a size limit.
   *
   * :param req: The Node request.
   * :param limit: Maximum bytes.
   * :return: A promise of the parsed object.
   * :raises Error: With a .status of 400 or 413 when the body is not usable.
   */
  static async readJson(req, limit = 8192) {
    if (req.body && typeof req.body === "object") {
      return req.body;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) {
        throw Object.assign(new Error("The request is too large."), {status: 413});
      }
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw Object.assign(new Error("The request is not valid JSON."), {status: 400});
    }
  }

  /**
   * Send a JSON reply that no cache keeps.
   *
   * :param res: The Node response.
   * :param status: The HTTP status.
   * :param body: The object to send.
   */
  static send(res, status, body) {
    res.statusCode = status;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify(body));
  }

  /**
   * Find the caller's address for rate limits.
   *
   * :param req: The Node request.
   * :return: The first forwarded address, or "unknown".
   */
  static ip(req) {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    return forwarded || req.socket?.remoteAddress || "unknown";
  }

  /**
   * The desk rules, re-exported so handlers import one module.
   */
  static desk = RiverbendDesk;
}
