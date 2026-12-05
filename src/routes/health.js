import { Router } from "express";
import mongoose from "mongoose";
import redisClient from "../config/redis.js";
import { isProd } from "../config/env.js";
const router = Router();
router.get("/", (_req, res) => res.json({ status: "ok", uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() }));
router.get("/ready", async (_req, res) => {
  const mongoReady = mongoose.connection.readyState === 1;
  let redisReady = !isProd;
  if (redisClient) {
    try { await redisClient.ping(); redisReady = true; }
    catch { redisReady = false; }
  }
  const ready = mongoReady && redisReady;
  res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not_ready", dependencies: { mongodb: mongoReady ? "connected" : "disconnected", redis: redisReady ? "connected" : isProd ? "disconnected" : "optional" } });
});
export default router;
