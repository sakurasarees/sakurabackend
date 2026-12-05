import Redis from "ioredis";
import { env } from "./env.js";
import { logger } from "./logger.js";

// Redis is optional for local development. Production startup requires Redis for
// shared rate limiting and catalogue caching.
let client = null;

if (env.REDIS_URL) {
  client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: true });
  client.on("error", (err) => logger.warn({ err }, "Redis error (caching disabled for this op)"));
  client.connect().catch((err) => logger.warn({ err }, "Redis connect failed — continuing without cache"));
}

export const ensureRedisConnection = async () => {
  if (!client) throw new Error("REDIS_URL is required");
  await client.ping();
};

export const cache = {
  enabled: Boolean(client),

  async get(key) {
    if (!client) return null;
    try {
      const val = await client.get(key);
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  },

  async set(key, value, ttlSeconds = 60) {
    if (!client) return;
    try {
      await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
    } catch {
      /* cache write failures should never break the request */
    }
  },

  async del(pattern) {
    if (!client) return;
    try {
      // SCAN avoids blocking Redis with KEYS on large production keyspaces.
      let cursor = "0";
      do {
        const [nextCursor, keys] = await client.scan(cursor, "MATCH", pattern, "COUNT", 200);
        cursor = nextCursor;
        if (keys.length) await client.del(...keys);
      } while (cursor !== "0");
    } catch {
      /* noop */
    }
  },
};

export default client;
