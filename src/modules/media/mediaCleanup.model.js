import mongoose from "mongoose";

const mediaCleanupSchema = new mongoose.Schema({
  publicId: { type: String, required: true, unique: true },
  resourceType: { type: String, enum: ["image", "video"], default: "image" },
  status: { type: String, enum: ["pending", "failed"], default: "pending" },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  lockedUntil: Date,
  lastError: String,
}, { timestamps: true });
mediaCleanupSchema.index({ status: 1, nextAttemptAt: 1, lockedUntil: 1 });
export const MediaCleanup = mongoose.model("MediaCleanup", mediaCleanupSchema);
