// POST /api/book: validate a booking with the same rules as the page and the agents,
// claim the time slot atomically, and store the booking. It fails closed: any storage
// problem answers 503 and nothing is reported as booked.
import { randomBytes } from "node:crypto";
import { Api } from "./_desk-server.js";
import { Store, StoreUnavailable } from "./_store.js";

const ALLOWED = ["slotId", "serviceId", "problem", "zip", "name", "phone", "address", "requestId"];
const HOURLY_LIMIT = 20;

/**
 * Make a short booking id such as NW-7K3QX9.
 *
 * :return: The id.
 */
function newBookingId() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  return `NW-${[...bytes].map((b) => alphabet[b % alphabet.length]).join("")}`;
}

/**
 * Handle a booking request.
 *
 * :param req: The request.
 * :param res: The response.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("allow", "POST");
    return Api.send(res, 405, {ok: false, reason: "Use POST."});
  }
  try {
    const body = await Api.readJson(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Api.send(res, 400, {ok: false, reason: "The request must be a JSON object."});
    }
    const extra = Object.keys(body).filter((key) => !ALLOWED.includes(key));
    if (extra.length) {
      return Api.send(res, 400, {ok: false, reason: `Unknown field: ${extra[0]}.`, field: extra[0]});
    }
    const booking = {};
    for (const key of ALLOWED) {
      booking[key] = typeof body[key] === "string" ? body[key].trim() : "";
    }
    if (!/^[A-Za-z0-9-]{8,64}$/.test(booking.requestId)) {
      return Api.send(res, 400, {ok: false, reason: "A request id is required.", field: "requestId"});
    }

    const hour = Math.floor(Date.now() / 3600000);
    if (await Store.count(`rl:book:${Api.ip(req)}:${hour}`, 3600) > HOURLY_LIMIT) {
      return Api.send(res, 429, {ok: false, reason: "Too many booking requests. Please try again later."});
    }

    // The same request id returns the same booking, so a repeat never books twice.
    const earlier = await Store.get(`req:${booking.requestId}`);
    if (earlier) {
      return Api.send(res, 200, {ok: true, bookingId: earlier, duplicate: true});
    }

    const data = Api.loadData();
    const taken = await Store.smembers("taken");
    const check = Api.desk.checkBooking(data, taken, booking, true);
    if (!check.ok) {
      return Api.send(res, check.field === "slotId" ? 409 : 422, {ok: false, reason: check.reason, field: check.field});
    }

    const bookingId = newBookingId();
    // The atomic step: only one request can claim a slot.
    if (!(await Store.claim(`slot:${booking.slotId}`, bookingId))) {
      return Api.send(res, 409, {ok: false, reason: "That time was just taken. Pick another time.", field: "slotId"});
    }
    const record = {
      id: bookingId,
      createdAt: new Date().toISOString(),
      slotId: booking.slotId,
      serviceId: booking.serviceId,
      problem: booking.problem,
      zip: booking.zip,
      name: booking.name,
      phone: booking.phone,
      address: booking.address,
    };
    await Store.set(`booking:${bookingId}`, JSON.stringify(record));
    await Store.zadd("bookings", Date.now(), bookingId);
    await Store.sadd("taken", booking.slotId);
    await Store.claim(`req:${booking.requestId}`, bookingId, 86400);
    return Api.send(res, 200, {ok: true, bookingId});
  } catch (error) {
    if (error instanceof StoreUnavailable) {
      return Api.send(res, 503, {ok: false, reason: "Bookings are not available right now. Nothing was booked."});
    }
    if (error.status) {
      return Api.send(res, error.status, {ok: false, reason: error.message});
    }
    console.error("book failed", error);
    return Api.send(res, 500, {ok: false, reason: "Something went wrong. The booking may not have been saved."});
  }
}
