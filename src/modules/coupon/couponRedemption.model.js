import mongoose from "mongoose";
const schema = new mongoose.Schema({ coupon: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", required: true }, user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true }, discountAmount: { type: Number, required: true } }, { timestamps: true });
schema.index({ coupon: 1, user: 1 }, { unique: true });
export const CouponRedemption = mongoose.model("CouponRedemption", schema);
