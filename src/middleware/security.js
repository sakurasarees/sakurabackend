import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import mongoSanitize from "express-mongo-sanitize";
import hpp from "hpp";
import { ApiError } from "../utils/ApiError.js";
import { corsOrigins, env, isProd } from "../config/env.js";
import redisClient from "../config/redis.js";

class RedisRateLimitStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.local = new Map();
  }
  init(options) { this.windowMs = options.windowMs; }
  async increment(key) {
    const redisKey = `${this.prefix}:${key}`;
    if (redisClient) {
      try {
        const result = await redisClient.eval(
          "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); end; return {n, redis.call('PTTL', KEYS[1])}",
          1, redisKey, this.windowMs
        );
        const totalHits = Number(result[0]);
        const ttl = Math.max(0, Number(result[1]));
        return { totalHits, resetTime: new Date(Date.now() + ttl) };
      } catch (error) {
        if (isProd) throw ApiError.serviceUnavailable("Rate limiting service is temporarily unavailable");
        // Development can fall back to a bounded local counter.
      }
    }
    const now = Date.now();
    if (this.local.size > 10000) {
      for (const [localKey, entry] of this.local) if (entry.resetAt <= now) this.local.delete(localKey);
      if (this.local.size > 20000) this.local.clear();
    }
    const current = this.local.get(key);
    if (!current || current.resetAt <= now) {
      const next = { totalHits: 1, resetAt: now + this.windowMs };
      this.local.set(key, next);
      return { totalHits: 1, resetTime: new Date(next.resetAt) };
    }
    current.totalHits += 1;
    return { totalHits: current.totalHits, resetTime: new Date(current.resetAt) };
  }
  async decrement(key) {
    const current = this.local.get(key);
    if (current) current.totalHits = Math.max(0, current.totalHits - 1);
  }
  async resetKey(key) {
    this.local.delete(key);
    if (redisClient) await redisClient.del(`${this.prefix}:${key}`).catch(() => {});
  }
  async shutdown() { this.local.clear(); }
}

export const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin || corsOrigins.includes(origin)) return callback(null, true);
    return callback(ApiError.forbidden("Origin is not allowed"));
  },
  credentials: true,
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id", "X-CSRF-Token"],
  maxAge: 600,
});

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 240 : 1000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new RedisRateLimitStore("sakura:rl:api"),
  message: { message: "Too many requests. Please try again later." },
  skip: (req) => req.path === "/health" || req.path === "/payments/razorpay/webhook",
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new RedisRateLimitStore("sakura:rl:auth"),
  message: { message: "Too many authentication attempts. Please try again later." },
});


export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 30 : 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new RedisRateLimitStore("sakura:rl:uploads"),
  message: { message: "Upload rate limit reached. Please try again later." },
});

export const requireTrustedOrigin = (req, res, next) => {
  const origin = req.get("origin");
  if (!origin || !corsOrigins.includes(origin)) return next(ApiError.forbidden("Untrusted request origin"));
  next();
};

export const securityMiddleware = [
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: isProd ? undefined : false,
  }),
  mongoSanitize(),
  hpp(),
];
