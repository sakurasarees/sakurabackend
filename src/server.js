import app from "./app.js";
import mongoose from "mongoose";
import { env, isProd } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { logger } from "./config/logger.js";
import { processMediaCleanupBatch } from "./modules/media/mediaCleanup.service.js";
import { expirePendingPaymentOrders } from "./modules/order/orderExpiry.service.js";
import { processNotificationBatch } from "./modules/notification/notification.service.js";
import { cleanupStaleTempUploads } from "./modules/product/upload.js";
import redisClient, { ensureRedisConnection } from "./config/redis.js";

const start = async () => {
  await connectDB();
  if (isProd) await ensureRedisConnection();
  await cleanupStaleTempUploads();

  const cleanupTimer = setInterval(() => processMediaCleanupBatch().catch((err) => logger.error({ err }, "Media cleanup worker failed")), 30_000);
  const orderExpiryTimer = setInterval(() => expirePendingPaymentOrders().catch((err) => logger.error({ err }, "Payment expiry worker failed")), 60_000);
  const notificationTimer = setInterval(() => processNotificationBatch().catch((err) => logger.error({ err }, "Notification worker failed")), 30_000);
  cleanupTimer.unref();
  orderExpiryTimer.unref();
  notificationTimer.unref();

  const server = app.listen(env.PORT, () => logger.info({ port: env.PORT, env: env.NODE_ENV }, "Sakura API started"));
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down gracefully");
    clearInterval(cleanupTimer);
    clearInterval(orderExpiryTimer);
    clearInterval(notificationTimer);
    setTimeout(() => process.exit(1), 15_000);
    server.close(async () => {
      try {
        await Promise.allSettled([mongoose.disconnect(), redisClient?.quit?.()]);
        process.exit(0);
      } catch (error) {
        logger.error({ err: error }, "Shutdown cleanup failed");
        process.exit(1);
      }
    });
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled rejection");
    shutdown("unhandledRejection");
  });
  process.once("uncaughtException", (error) => {
    logger.fatal({ err: error }, "Uncaught exception");
    shutdown("uncaughtException");
  });
};

start().catch((error) => {
  logger.fatal({ err: error }, "Server startup failed");
  process.exit(1);
});
