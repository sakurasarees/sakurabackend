import express from "express";
import cookieParser from "cookie-parser";
import compression from "compression";
import morgan from "morgan";
import pinoHttp from "pino-http";

import { logger } from "./config/logger.js";
import { corsMiddleware, apiLimiter, securityMiddleware } from "./middleware/security.js";
import { trustProxy } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import apiRouter from "./routes/index.js";
import healthRouter from "./routes/health.js";
import path from "path";
import seoRouter from "./routes/seo.js";

export const app = express();

app.disable("x-powered-by");
if (trustProxy !== false) app.set("trust proxy", trustProxy);

app.use(corsMiddleware);
app.use(...securityMiddleware);
app.use(compression());
app.use(
  express.json({
    limit: "100kb", // bounded JSON payloads; media is handled through disk-backed multipart upload
    verify: (req, res, buf) => {
      // Retain raw bytes only for the signed payment webhook, not every API request.
      if (req.originalUrl?.includes("/payments/razorpay/webhook")) req.rawBody = Buffer.from(buf);
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());

app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));
if (process.env.NODE_ENV !== "production") app.use(morgan("dev"));

app.use("/uploads", express.static(path.resolve("public/uploads"), { maxAge: "1d", immutable: true, dotfiles: "deny", index: false }));
app.use("/health", healthRouter);
app.use("/sitemap.xml", seoRouter);
app.use("/api/v1", apiLimiter, apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);
export default app;