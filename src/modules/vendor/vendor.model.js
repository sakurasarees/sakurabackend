import mongoose from "mongoose";
const vendorSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  email: { type: String, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  notes: { type: String, maxlength: 1000 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
vendorSchema.index({ isActive: 1, name: 1 });
export const Vendor = mongoose.model("Vendor", vendorSchema);
