import mongoose from "mongoose";
const schema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, required: true, maxlength: 120 },
  method: { type: String, required: true, maxlength: 10 },
  path: { type: String, required: true, maxlength: 500 },
  resourceId: { type: String, maxlength: 100 },
  statusCode: Number,
  ip: String,
  userAgent: { type: String, maxlength: 300 },
}, { timestamps: true });
schema.index({ actor: 1, createdAt: -1 });
schema.index({ action: 1, createdAt: -1 });
export const AuditLog = mongoose.model("AuditLog", schema);
