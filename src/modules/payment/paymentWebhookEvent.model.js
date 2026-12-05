import mongoose from "mongoose";
const schema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true },
  event: { type: String, required: true },
  status: { type: String, enum: ["processing", "processed", "failed"], default: "processing" },
  lockedUntil: Date,
  processedAt: Date,
  lastError: String,
}, { timestamps: true });
schema.index({ status: 1, lockedUntil: 1 });
export const PaymentWebhookEvent = mongoose.model("PaymentWebhookEvent", schema);
