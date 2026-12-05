import fs from "fs";
import path from "path";
import { MediaCleanup } from "./mediaCleanup.model.js";
import { cloudinary, cloudinaryConfiguredFlag } from "../product/upload.js";
import { logger } from "../../config/logger.js";

export const enqueueMediaCleanup = async (media = [], session = null) => {
  const docs = media.filter((item) => item?.publicId).map((item) => ({
    publicId: item.publicId,
    resourceType: item.resourceType || item.type || "image",
    status: "pending",
    attempts: 0,
    nextAttemptAt: new Date(),
  }));
  if (docs.length) await MediaCleanup.bulkWrite(docs.map((doc) => ({
    updateOne: { filter: { publicId: doc.publicId }, update: { $setOnInsert: doc }, upsert: true },
  })), { ordered: false, ...(session ? { session } : {}) });
};

export const processMediaCleanupBatch = async (batchSize = 10) => {
  for (let i = 0; i < batchSize; i += 1) {
    const now = new Date();
    const job = await MediaCleanup.findOneAndUpdate({
      status: "pending",
      nextAttemptAt: { $lte: now },
      $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
    }, { $set: { lockedUntil: new Date(now.getTime() + 120000) } }, { new: true, sort: { createdAt: 1 } });
    if (!job) break;
    try {
      if (job.publicId.startsWith("local:")) {
        const fileName = path.basename(job.publicId.slice(6));
        await fs.promises.unlink(path.resolve("public/uploads", fileName)).catch((error) => {
          if (error.code !== "ENOENT") throw error;
        });
      } else if (cloudinaryConfiguredFlag) {
        const result = await cloudinary.uploader.destroy(job.publicId, { resource_type: job.resourceType });
        if (result.result !== "ok" && result.result !== "not found") throw new Error(`Cloudinary deletion result: ${result.result}`);
      } else {
        throw new Error("Cloudinary credentials are unavailable; refusing to discard cleanup job");
      }
      await job.deleteOne();
    } catch (error) {
      const attempts = job.attempts + 1;
      await MediaCleanup.updateOne({ _id: job._id }, {
        $set: {
          attempts,
          status: attempts >= 8 ? "failed" : "pending",
          nextAttemptAt: new Date(Date.now() + Math.min(60 * 60 * 1000, 1000 * (2 ** attempts))),
          lockedUntil: null,
          lastError: String(error.message || error).slice(0, 500),
        },
      });
      logger.error({ err: error, publicId: job.publicId, attempts }, "Media cleanup failed");
    }
  }
};
