import { Review } from "./review.model.js";
import { Product } from "../product/product.model.js";
import { Order } from "../order/order.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
export const listProductReviews = catchAsync(async (req, res) => {
  const reviews = await Review.find({ product: req.params.productId, status: "approved" }).populate("user", "name").sort("-createdAt").limit(50).lean();
  res.json({ reviews });
});
export const createReview = catchAsync(async (req, res) => {
  const order = await Order.findOne({ _id: req.body.orderId, user: req.user._id, status: "delivered" });
  if (!order || !order.items.some((item) => item.product.toString() === req.params.productId)) throw ApiError.forbidden("A delivered purchase is required to review this product");
  const product = await Product.findOne({ _id: req.params.productId, isActive: true });
  if (!product) throw ApiError.notFound("Product not found");
  const review = await Review.create({ product: product._id, user: req.user._id, order: order._id, rating: req.body.rating, title: req.body.title, comment: req.body.comment });
  res.status(201).json({ review, message: "Review submitted for moderation" });
});
export const moderateReview = catchAsync(async (req, res) => {
  const review = await Review.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (!review) throw ApiError.notFound("Review not found");
  const stats = await Review.aggregate([{ $match: { product: review.product, status: "approved" } }, { $group: { _id: "$product", average: { $avg: "$rating" }, count: { $sum: 1 } } }]);
  await Product.updateOne({ _id: review.product }, { ratingsAverage: Math.round((stats[0]?.average || 0) * 10) / 10, ratingsCount: stats[0]?.count || 0 });
  res.json({ review });
});

export const listPendingReviews = catchAsync(async (_req, res) => {
  const reviews = await Review.find({ status: "pending" }).populate("user", "name email").populate("product", "title slug").sort("createdAt").limit(100).lean();
  res.json({ reviews });
});
