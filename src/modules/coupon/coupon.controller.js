import { Coupon } from "./coupon.model.js";
import { CouponRedemption } from "./couponRedemption.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { calculateCouponDiscount } from "../../utils/commerce.js";
export const validateCoupon = catchAsync(async (req, res) => {
  const code = req.body.code.trim().toUpperCase();
  const amount = Number(req.body.subtotal);
  if (!Number.isFinite(amount) || amount < 0) throw ApiError.badRequest("Invalid subtotal");
  const now = new Date();
  const coupon = await Coupon.findOne({ code, isActive: true, $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }] }] });
  if (!coupon) throw ApiError.badRequest("Coupon is invalid or expired");
  if (amount < coupon.minOrderAmount) throw ApiError.badRequest(`Minimum order amount is ₹${coupon.minOrderAmount}`);
  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) throw ApiError.badRequest("Coupon usage limit reached");
  const alreadyUsed = await CouponRedemption.exists({ coupon: coupon._id, user: req.user._id });
  if (alreadyUsed) throw ApiError.badRequest("You have already used this coupon");
  const discount = calculateCouponDiscount({ subtotal: amount, type: coupon.type, value: coupon.value, maxDiscount: coupon.maxDiscount });
  res.json({ code: coupon.code, discount, type: coupon.type });
});
export const listCoupons = catchAsync(async (_req, res) => res.json({ coupons: await Coupon.find().sort("-createdAt").lean() }));
export const createCoupon = catchAsync(async (req, res) => {
  if (req.body.type === "percentage" && req.body.value > 100) throw ApiError.badRequest("Percentage discount cannot exceed 100%");
  if (req.body.startsAt && req.body.expiresAt && req.body.expiresAt <= req.body.startsAt) throw ApiError.badRequest("Coupon expiry must be after its start date");
  const coupon = await Coupon.create({ ...req.body, code: req.body.code.toUpperCase() });
  res.status(201).json({ coupon });
});
export const updateCoupon = catchAsync(async (req, res) => {
  const existing = await Coupon.findById(req.params.id);
  if (!existing) throw ApiError.notFound("Coupon not found");
  const next = { ...existing.toObject(), ...req.body };
  if (next.type === "percentage" && next.value > 100) throw ApiError.badRequest("Percentage discount cannot exceed 100%");
  if (next.startsAt && next.expiresAt && next.expiresAt <= next.startsAt) throw ApiError.badRequest("Coupon expiry must be after its start date");
  Object.assign(existing, req.body);
  await existing.save();
  res.json({ coupon: existing });
});
