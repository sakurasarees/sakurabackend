import crypto from "crypto";

export const effectiveProductPrice = (product) =>
  product.discountPrice != null && product.discountPrice < product.price ? product.discountPrice : product.price;

export const calculateCouponDiscount = ({ subtotal, type, value, maxDiscount }) => {
  if (!Number.isFinite(subtotal) || subtotal < 0 || !Number.isFinite(value) || value < 0) throw new TypeError("Invalid coupon calculation input");
  const raw = type === "percentage" ? subtotal * value / 100 : value;
  const capped = maxDiscount == null ? raw : Math.min(raw, maxDiscount);
  return Math.min(subtotal, Math.round(capped * 100) / 100);
};

export const calculateShippingFee = ({ subtotal, fee, freeThreshold }) => {
  if (![subtotal, fee, freeThreshold].every(Number.isFinite) || subtotal < 0 || fee < 0 || freeThreshold < 0) throw new TypeError("Invalid shipping calculation input");
  return freeThreshold > 0 && subtotal >= freeThreshold ? 0 : fee;
};

export const isValidIndianPincode = (value) => /^\d{6}$/.test(String(value || ""));

export const safeHexEqual = (left, right) => {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length || left.length % 2 !== 0 || !/^[a-f\d]*$/i.test(left) || !/^[a-f\d]*$/i.test(right)) return false;
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
