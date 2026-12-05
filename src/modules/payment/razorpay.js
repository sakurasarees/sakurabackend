import Razorpay from "razorpay";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";

const configured = Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

export const razorpay = configured
  ? new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET })
  : null;

// amountInRupees is the SERVER-CALCULATED order total — never trust an
// amount sent from the client.
export const createRazorpayOrder = async (amountInRupees, receiptId) => {
  if (!razorpay) {
    throw ApiError.internal("Razorpay is not configured. Add RAZORPAY_KEY_ID / SECRET to .env");
  }
  return razorpay.orders.create({
    amount: Math.round(amountInRupees * 100), // paise
    currency: "INR",
    receipt: receiptId,
  });
};
