import mongoose from "mongoose";
const reviewSchema = new mongoose.Schema({ product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true }, user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true }, rating: { type: Number, required: true, min: 1, max: 5 }, title: { type: String, maxlength: 120 }, comment: { type: String, maxlength: 2000 }, status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" } }, { timestamps: true });
reviewSchema.index({ product: 1, status: 1, createdAt: -1 });
reviewSchema.index({ product: 1, user: 1 }, { unique: true });
export const Review = mongoose.model("Review", reviewSchema);
