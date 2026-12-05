import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
const pincodes = new Set(env.SERVICEABLE_PINCODES.split(",").map((value) => value.trim()).filter(Boolean));
export const quoteShipping = catchAsync(async (req, res) => {
  const pincode = String(req.params.pincode || "");
  if (!/^\d{6}$/.test(pincode)) throw ApiError.badRequest("Enter a valid 6-digit pincode");
  if (!pincodes.size) return res.status(503).json({ serviceable: null, configured: false, message: "Shipping serviceability is not configured yet" });
  const serviceable = pincodes.has(pincode);
  const rawSubtotal = Number(req.query.subtotal || 0);
  if (!Number.isFinite(rawSubtotal) || rawSubtotal < 0 || rawSubtotal > 10000000) throw ApiError.badRequest("Invalid subtotal");
  const subtotal = rawSubtotal;
  const freeThreshold = env.FREE_SHIPPING_THRESHOLD_RUPEES;
  const fee = freeThreshold > 0 && subtotal >= freeThreshold ? 0 : env.SHIPPING_FEE_RUPEES;
  res.json({ serviceable, configured: true, fee, currency: "INR", estimatedDays: serviceable ? { min: 4, max: 8 } : null });
});
