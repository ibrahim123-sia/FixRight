// GET /api/taken: the ids of booked time slots, and nothing else. No personal data.
import { Api } from "./_desk-server.js";
import { Store, StoreUnavailable } from "./_store.js";

/**
 * List the booked slot ids.
 *
 * :param req: The request.
 * :param res: The response.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("allow", "GET");
    return Api.send(res, 405, {ok: false, reason: "Use GET."});
  }
  try {
    return Api.send(res, 200, {taken: await Store.smembers("taken")});
  } catch (error) {
    if (error instanceof StoreUnavailable) {
      return Api.send(res, 503, {ok: false, reason: "Free times cannot be checked right now."});
    }
    console.error("taken failed", error);
    return Api.send(res, 500, {ok: false, reason: "Something went wrong."});
  }
}
