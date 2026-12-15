// FixRight's default inference router (spec section 4, "Default inference").
//   POST /api/llm/v1/chat/completions   OpenAI-format chat, streamed back unchanged
//   GET  /api/llm/v1/models             the one model this router serves
// The site pays for these calls with its own provider keys, which live only in server
// environment variables (GROQ_API_KEY, then GEMINI_API_KEY as a fallback). The browser
// sends no Authorization header; any it sends is dropped. Strict limits apply per visitor
// and per day, the model is fixed, and the output length is capped.
import { Store, StoreUnavailable } from "./_store.js";

const MODEL = "openai/gpt-oss-120b";
// Providers are tried in order. A rate limit, a missing model or a server error moves on to
// the next one, because free keys have small quotas. The visitor's chosen model name is
// never forwarded: each entry has its own.
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GROQ = "https://api.groq.com/openai/v1/chat/completions";
const PROVIDERS = [
  {name: "gemini-lite", url: GEMINI, key: () => process.env.GEMINI_API_KEY, model: () => "gemini-3.1-flash-lite", extra: {}},
  {name: "gemini-3-flash", url: GEMINI, key: () => process.env.GEMINI_API_KEY, model: () => "gemini-3-flash-preview", extra: {}},
  {name: "gemini", url: GEMINI, key: () => process.env.GEMINI_API_KEY, model: () => process.env.GEMINI_MODEL || "gemini-flash-latest", extra: {}},
  {name: "groq", url: GROQ, key: () => process.env.GROQ_API_KEY, model: () => process.env.GROQ_MODEL || MODEL, extra: {reasoning_effort: "low"}},
  {name: "groq-20b", url: GROQ, key: () => process.env.GROQ_API_KEY, model: () => "openai/gpt-oss-20b", extra: {reasoning_effort: "low"}},
];

// A provider that just failed is skipped for a short time, so one slow or overloaded provider
// does not delay every step of a flow. If every provider is marked, all are tried again.
const COOLDOWN_MS = 45000;
const sick = new Map();

const LIMITS = {
  perMinute: 30,
  perDay: 400,
  globalPerDay: 4000,
  maxBodyBytes: 250 * 1024,
  maxOutputTokens: 1500,
  maxMessages: 80,
};

const ALLOWED_FIELDS = ["messages", "stream", "tools", "tool_choice", "temperature", "max_tokens", "parallel_tool_calls", "stop"];

const ALLOWED_ORIGINS = [
  "https://fixright-rho.vercel.app",
  "https://fixright-plumber.vercel.app",
  "https://fixright-hvac.vercel.app",
  "https://fixright-electrician.vercel.app",
  "https://fixright-plumber2.vercel.app",
  "https://fixright-hvac2.vercel.app",
];

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/;

/**
 * Set the CORS headers for an allowed origin. They go on every reply, errors included,
 * or the chat could only say that it could not connect.
 *
 * :param req: The request.
 * :param res: The response.
 * :return: True when the caller's origin is allowed.
 */
function cors(req, res) {
  const origin = String(req.headers.origin || "");
  const ok = ALLOWED_ORIGINS.includes(origin) || LOCAL_ORIGIN.test(origin);
  if (ok) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-allow-methods", "POST, GET, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type");
    res.setHeader("access-control-max-age", "600");
  }
  return ok;
}

/**
 * Send a short plain-text reply, which the chat shows as written.
 *
 * :param res: The response.
 * :param status: The HTTP status.
 * :param text: The message.
 */
function plain(res, status, text) {
  res.statusCode = status;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(text);
}

/**
 * Read the request body, refusing anything over the size limit.
 *
 * :param req: The request.
 * :return: A promise of the parsed JSON object.
 * :raises Error: With a .status when the body is too large or not JSON.
 */
async function readBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMITS.maxBodyBytes) {
      throw Object.assign(new Error("That request is too large."), {status: 413});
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
 * Find the caller's address for limits.
 *
 * :param req: The request.
 * :return: The first forwarded address, or "unknown".
 */
function ipOf(req) {
  return String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
}

const local = new Map();

/**
 * Count one call. It uses the shared database when there is one. Without it (or when it
 * is unreachable) it counts in this instance's memory, which is weaker, so the provider
 * keys are free-tier keys with their own limits as a last backstop.
 *
 * :param key: The counter's key.
 * :param seconds: The window length.
 * :return: A promise of the count including this call.
 */
async function count(key, seconds) {
  try {
    return await Store.count(key, seconds);
  } catch (error) {
    if (!(error instanceof StoreUnavailable)) {
      throw error;
    }
    const now = Date.now();
    const entry = local.get(key);
    if (!entry || entry.until < now) {
      local.set(key, {until: now + seconds * 1000, n: 1});
      return 1;
    }
    entry.n += 1;
    return entry.n;
  }
}

/**
 * Apply the limits.
 *
 * :param req: The request.
 * :return: A promise of a refusal message, or null when the call may go on.
 */
async function overLimit(req) {
  const ip = ipOf(req);
  const day = new Date().toISOString().slice(0, 10);
  const minute = Math.floor(Date.now() / 60000);
  if (await count(`llm:min:${ip}:${minute}`, 90) > LIMITS.perMinute) {
    return "Too many requests in a minute. Wait a little, or add your own key in ⚙ AI model settings.";
  }
  if (await count(`llm:day:${ip}:${day}`, 90000) > LIMITS.perDay) {
    return "Today's free allowance for your connection is used up. To keep going, add your own key in ⚙ AI model settings.";
  }
  if (await count(`llm:all:${day}`, 90000) > LIMITS.globalPerDay) {
    return "Today's free allowance on this site is used up. To keep going, add your own key in ⚙ AI model settings.";
  }
  return null;
}

/**
 * Make the earlier tool calls in a conversation acceptable to the provider. One chat can
 * be answered by different providers from one step to the next (when one is rate limited),
 * and Gemini refuses tool calls that carry no signature or another model's signature. Its
 * documented marker skips that check. Groq has no such field, so it is removed.
 *
 * :param messages: The conversation.
 * :param kind: "gemini" or "groq".
 * :return: A copy of the conversation.
 */
function adaptMessages(messages, kind) {
  return messages.map((message) => {
    if (!message || !Array.isArray(message.tool_calls)) {
      return message;
    }
    const calls = message.tool_calls.map((call) => {
      const copy = {...call};
      if (kind === "gemini") {
        copy.extra_content = {google: {thought_signature: "skip_thought_signature_validator"}};
      } else {
        delete copy.extra_content;
      }
      return copy;
    });
    return {...message, tool_calls: calls};
  });
}

/**
 * Build the body sent to the provider: only allowed fields, a fixed model and a capped
 * output length.
 *
 * :param body: The browser's request body.
 * :param model: The provider's model name.
 * :return: The provider body.
 */
function providerBody(body, model, kind) {
  const out = {model};
  for (const key of ALLOWED_FIELDS) {
    if (body[key] !== undefined) {
      out[key] = body[key];
    }
  }
  out.messages = adaptMessages(out.messages, kind);
  const asked = Number(out.max_tokens);
  out.max_tokens = Number.isFinite(asked) && asked > 0 ? Math.min(asked, LIMITS.maxOutputTokens) : LIMITS.maxOutputTokens;
  return out;
}

/**
 * Call one provider and, if it answers, stream its reply back unchanged.
 *
 * :param provider: The provider entry.
 * :param body: The browser's request body.
 * :param res: The response.
 * :return: A promise of true when a reply was sent, false when the next provider should be tried.
 */
async function tryProvider(provider, body, res) {
  const key = provider.key();
  if (!key) {
    return false;
  }
  let upstream;
  const payload = JSON.stringify({...providerBody(body, provider.model(), provider.name.startsWith("gemini") ? "gemini" : "groq"), ...provider.extra});
  // Wait at most 12 seconds for the provider to start answering. An overload (503) or a slow
  // start is tried once more after a short pause, because it is usually brief.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      upstream = await fetch(provider.url, {
        method: "POST",
        headers: {"content-type": "application/json", authorization: `Bearer ${key}`},
        body: payload,
        signal: controller.signal,
      });
    } catch (error) {
      console.error(`${provider.name} unreachable (try ${attempt})`, error.name);
      upstream = null;
    } finally {
      clearTimeout(timer);
    }
    if (upstream && upstream.status !== 503) {
      break;
    }
    if (attempt === 1) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (!upstream) {
    sick.set(provider.name, Date.now() + COOLDOWN_MS);
    return false;
  }
  // Rate limits and server errors go to the next provider. A bad request is the caller's.
  if (upstream.status === 429 || upstream.status >= 500 || [401, 403, 404].includes(upstream.status)) {
    console.error(`${provider.name} answered ${upstream.status}`);
    sick.set(provider.name, Date.now() + COOLDOWN_MS);
    return false;
  }
  res.statusCode = upstream.status;
  res.setHeader("content-type", upstream.headers.get("content-type") || "application/json");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-fixright-provider", provider.name);
  if (!upstream.body) {
    res.end();
    return true;
  }
  const reader = upstream.body.getReader();
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) {
        break;
      }
      res.write(value);
    }
  } catch (error) {
    console.error(`${provider.name} stream broke`, error.name);
  }
  res.end();
  return true;
}

/**
 * Handle one request to the router.
 *
 * :param req: The request.
 * :param res: The response.
 */
export default async function handler(req, res) {
  const allowed = cors(req, res);
  if (req.method === "OPTIONS") {
    res.statusCode = allowed ? 204 : 403;
    return res.end();
  }
  if (req.headers.origin && !allowed) {
    return plain(res, 403, "This site's free router is only for FixRight and its demo contractor sites.");
  }
  const route = new URL(req.url, "http://local").searchParams.get("route") || "chat";
  if (route === "models" && req.method === "GET") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({object: "list", data: [{id: MODEL, object: "model", owned_by: "fixright"}]}));
  }
  if (route !== "chat" || req.method !== "POST") {
    res.setHeader("allow", "POST, GET, OPTIONS");
    return plain(res, 405, "Use POST /api/llm/v1/chat/completions.");
  }
  try {
    const body = await readBody(req);
    if (!body || !Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > LIMITS.maxMessages) {
      return plain(res, 400, "The request needs a list of messages.");
    }
    // Only the published model is served, whatever the page asks for.
    if (body.model && body.model !== MODEL && !String(body.model).startsWith("mock")) {
      return plain(res, 400, `This router serves only ${MODEL}. Add your own key in ⚙ AI model settings to pick another model.`);
    }
    const refusal = await overLimit(req);
    if (refusal) {
      return plain(res, 429, refusal);
    }
    const now = Date.now();
    const healthy = PROVIDERS.filter((p) => (sick.get(p.name) || 0) < now);
    const order = healthy.length ? healthy : PROVIDERS;
    for (const provider of order) {
      if (await tryProvider(provider, body, res)) {
        return;
      }
    }
    return plain(res, 503, "The free router could not reach an AI provider just now. Try again soon, or add your own key in ⚙ AI model settings.");
  } catch (error) {
    if (error.status) {
      return plain(res, error.status, error.message);
    }
    console.error("llm failed", error);
    return plain(res, 500, "The free router had a problem. Try again.");
  }
}
