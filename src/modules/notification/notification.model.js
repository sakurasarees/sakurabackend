import mongoose from "mongoose";
const schema = new mongoose.Schema({
  dedupeKey: { type: String, required: true, unique: true },
  recipient: { type: String, required: true, lowercase: true, trim: true },
  subject: { type: String, required: true, maxlength: 180 },
  html: { type: String, required: true, maxlength: 20000 },
  status: { type: String, enum: ["pending", "sent", "failed"], default: "pending" },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  lockedUntil: Date,
  sentAt: Date,
  lastError: String,
}, { timestamps: true });
schema.index({ status: 1, nextAttemptAt: 1, lockedUntil: 1 });
export const Notification = mongoose.model("Notification", schema);
