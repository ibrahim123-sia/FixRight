// Booking storage for this site. In production it uses a free Upstash Redis database
// over its REST API (added through the Vercel Marketplace). On a developer machine,
// with no database configured, it keeps data in memory so tests and local runs work.
// On Vercel with no database configured, it fails closed: no booking is accepted.

/**
 * The error thrown when no storage is available. The API answers 503 and never
 * pretends a booking was saved.
 */
export class StoreUnavailable extends Error {}

/**
 * Key-value storage with the few operations the booking API needs.
 */
export class Store {
  static PREFIX = "fixright:";

  static memory = {values: new Map(), sets: new Map(), zsets: new Map(), expires: new Map()};

  /**
   * Find the REST endpoint of the database, if one is configured.
   *
   * :return: {url, token} or null.
   */
  static config() {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    return url && token ? {url, token} : null;
  }

  /**
   * Tell whether this process may use the in-memory store: only outside Vercel.
   *
   * :return: True on a developer machine or in tests.
   */
  static useMemory() {
    return !Store.config() && !process.env.VERCEL;
  }

  /**
   * Run one Redis command.
   *
   * :param args: The command and its arguments, such as ["SET", key, value, "NX"].
   * :return: The command's result.
   * :raises StoreUnavailable: When no database is configured or it cannot be reached.
   */
  static async redis(...args) {
    const config = Store.config();
    if (!config) {
      throw new StoreUnavailable("Booking storage is not configured.");
    }
    let response;
    try {
      response = await fetch(config.url, {
        method: "POST",
        headers: {authorization: `Bearer ${config.token}`, "content-type": "application/json"},
        body: JSON.stringify(args),
      });
    } catch (error) {
      throw new StoreUnavailable(`Booking storage could not be reached: ${error.message}`);
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.error) {
      throw new StoreUnavailable(`Booking storage refused the request: ${body.error || response.status}`);
    }
    return body.result;
  }

  /**
   * Set a value only if the key is new.
   *
   * :param key: The key, without prefix.
   * :param value: The string value.
   * :param seconds: Optional expiry in seconds.
   * :return: True when this call created the key, false when it already existed.
   */
  static async claim(key, value, seconds = 0) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      if (Store.memory.values.has(full)) {
        return false;
      }
      Store.memory.values.set(full, value);
      return true;
    }
    const args = ["SET", full, value, "NX"];
    if (seconds) {
      args.push("EX", String(seconds));
    }
    return (await Store.redis(...args)) === "OK";
  }

  /**
   * Set a value, replacing any earlier one.
   *
   * :param key: The key, without prefix.
   * :param value: The string value.
   */
  static async set(key, value) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      Store.memory.values.set(full, value);
      return;
    }
    await Store.redis("SET", full, value);
  }

  /**
   * Read a value.
   *
   * :param key: The key, without prefix.
   * :return: The string, or null.
   */
  static async get(key) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      return Store.memory.values.get(full) ?? null;
    }
    return Store.redis("GET", full);
  }

  /**
   * Count one event in a time window, for rate limits.
   *
   * :param key: The key, without prefix.
   * :param seconds: The window length.
   * :return: The count including this event.
   */
  static async count(key, seconds) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      const now = Date.now();
      const entry = Store.memory.expires.get(full);
      if (!entry || entry.until < now) {
        Store.memory.expires.set(full, {until: now + seconds * 1000, count: 1});
        return 1;
      }
      entry.count += 1;
      return entry.count;
    }
    const count = await Store.redis("INCR", full);
    if (count === 1) {
      await Store.redis("EXPIRE", full, String(seconds));
    }
    return count;
  }

  /**
   * Add a member to a set.
   *
   * :param key: The set's key, without prefix.
   * :param member: The member.
   */
  static async sadd(key, member) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      const set = Store.memory.sets.get(full) || new Set();
      set.add(member);
      Store.memory.sets.set(full, set);
      return;
    }
    await Store.redis("SADD", full, member);
  }

  /**
   * List the members of a set.
   *
   * :param key: The set's key, without prefix.
   * :return: The members.
   */
  static async smembers(key) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      return [...(Store.memory.sets.get(full) || [])];
    }
    return Store.redis("SMEMBERS", full);
  }

  /**
   * Add a member to a sorted set.
   *
   * :param key: The sorted set's key, without prefix.
   * :param score: The score.
   * :param member: The member.
   */
  static async zadd(key, score, member) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      const list = Store.memory.zsets.get(full) || [];
      list.push({score, member});
      Store.memory.zsets.set(full, list);
      return;
    }
    await Store.redis("ZADD", full, String(score), member);
  }

  /**
   * List the newest members of a sorted set.
   *
   * :param key: The sorted set's key, without prefix.
   * :param limit: How many to return.
   * :return: The members, highest score first.
   */
  static async newest(key, limit) {
    const full = Store.PREFIX + key;
    if (Store.useMemory()) {
      return [...(Store.memory.zsets.get(full) || [])]
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((entry) => entry.member);
    }
    return Store.redis("ZREVRANGE", full, "0", String(limit - 1));
  }

  /**
   * Forget everything in the in-memory store. Tests call it.
   */
  static resetMemory() {
    Store.memory = {values: new Map(), sets: new Map(), zsets: new Map(), expires: new Map()};
  }
}
