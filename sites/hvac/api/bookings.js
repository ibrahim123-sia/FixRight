// GET /api/bookings: the "Bookings received" list for the business owner. It needs the
// demo PIN in the x-demo-pin header (from the BOOKINGS_PIN environment variable) and
// never returns a full phone number or street address.
import { timingSafeEqual } from "node:crypto";
import { Api } from "./_desk-server.js";
import { Store, StoreUnavailable } from "./_store.js";

/**
 * Compare two strings in constant time.
 *
 * :param a: The first string.
 * :param b: The second string.
 * :return: True when equal.
 */
function sameSecret(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Mask a name to a first name and an initial.
 *
 * :param name: The full name.
 * :return: Such as "Jane D.".
 */
export function maskName(name) {
  const parts = String(name).trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

/**
 * Mask a phone number to its last two digits.
 *
 * :param phone: The phone number.
 * :return: Such as "***-***-**34".
 */
export function maskPhone(phone) {
  const digits = String(phone).replace(/\D/g, "");
  return `***-***-**${digits.slice(-2)}`;
}

/**
 * Mask a street address, keeping only the ZIP code.
 *
 * :param zip: The job's ZIP code.
 * :return: Such as "Address hidden, ZIP 75202".
 */
export function maskAddress(zip) {
  return `Address hidden, ZIP ${zip}`;
}

/**
 * List recent bookings with private fields masked.
 *
 * :param req: The request.
 * :param res: The response.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("allow", "GET");
    return Api.send(res, 405, {ok: false, reason: "Use GET."});
  }
  const pin = process.env.BOOKINGS_PIN;
  if (!pin) {
    return Api.send(res, 503, {ok: false, reason: "The bookings page is not set up."});
  }
  try {
    const hour = Math.floor(Date.now() / 600000);
    if (await Store.count(`rl:pin:${Api.ip(req)}:${hour}`, 600) > 10) {
      return Api.send(res, 429, {ok: false, reason: "Too many tries. Wait ten minutes."});
    }
    if (!sameSecret(req.headers["x-demo-pin"] || "", pin)) {
      return Api.send(res, 401, {ok: false, reason: "Wrong PIN."});
    }
    const ids = await Store.newest("bookings", 50);
    const data = Api.loadData();
    const bookings = [];
    for (const id of ids) {
      const raw = await Store.get(`booking:${id}`);
      if (!raw) {
        continue;
      }
      const record = JSON.parse(raw);
      const service = data.services.find((s) => s.id === record.serviceId);
      bookings.push({
        id: record.id,
        createdAt: record.createdAt,
        slot: record.slotId.replace("@", " at "),
        service: service ? service.name : record.serviceId,
        problem: record.problem,
        name: maskName(record.name),
        phone: maskPhone(record.phone),
        address: maskAddress(record.zip),
      });
    }
    return Api.send(res, 200, {bookings});
  } catch (error) {
    if (error instanceof StoreUnavailable) {
      return Api.send(res, 503, {ok: false, reason: "Bookings cannot be read right now."});
    }
    console.error("bookings failed", error);
    return Api.send(res, 500, {ok: false, reason: "Something went wrong."});
  }
}
