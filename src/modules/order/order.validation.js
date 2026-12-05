import { z } from "zod";

export const createOrderSchema = z.object({
  addressId: z.string().min(1, "Shipping address is required"),
  paymentMethod: z.enum(["cod", "razorpay"]),
  couponCode: z.string().trim().max(32).optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(["pending_payment", "processing", "shipped", "delivered", "cancelled", "returned"]),
  trackingNumber: z.string().max(100).optional(),
  trackingUrl: z.string().url().max(500).refine((value) => { try { return ["https:", "http:"].includes(new URL(value).protocol); } catch { return false; } }, "Tracking URL must use HTTP or HTTPS").optional(),
  shippingProvider: z.string().max(100).optional(),
});

export const returnRequestSchema = z.object({ reason: z.string().trim().min(10).max(1000) });
export const reviewReturnSchema = z.object({ status: z.enum(["approved", "rejected"]), adminNote: z.string().max(1000).optional() });
