import pino from "pino";
import { isProd } from "./env.js";

export const logger = pino(
  isProd
    ? { level: "info", redact: { paths: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie", "req.rawBody"], censor: "[REDACTED]" } }
    : {
        level: "debug",
        redact: { paths: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie", "req.rawBody"], censor: "[REDACTED]" },
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
        },
      }
);
