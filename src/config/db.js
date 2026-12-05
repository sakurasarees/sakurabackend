import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "./logger.js";

mongoose.set("strictQuery", true);

export const connectDB = async () => {
  try {
    await mongoose.connect(env.MONGO_URI, {
      maxPoolSize: 10,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxIdleTimeMS: 30000,
      autoIndex: process.env.NODE_ENV !== "production",
    });
    if (process.env.NODE_ENV === "production") {
      const topology = await mongoose.connection.db.admin().command({ hello: 1 });
      if (!topology.setName) throw new Error("Production MongoDB must be a replica set because checkout and inventory use transactions");
    }
    logger.info(`✅ MongoDB connected: ${mongoose.connection.host}`);
  } catch (err) {
    logger.error({ err }, "❌ MongoDB connection failed");
    process.exit(1);
  }

  mongoose.connection.on("error", (err) => logger.error({ err }, "MongoDB error"));
  mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
};

export const disconnectDB = async () => {
  await mongoose.connection.close();
};
