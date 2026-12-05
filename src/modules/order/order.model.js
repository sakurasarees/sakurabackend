import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    title: String,
    image: String,
    price: { type: Number, required: true }, // price at time of order
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const shippingAddressSchema = new mongoose.Schema(
  {
    line1: { type: String, required: true },
    line2: String,
    city: { type: String, required: true },
    state: { type: String, required: true },
    postalCode: { type: String, required: true },
    country: { type: String, default: "India" },
    phone: String,
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, select: false },
    checkoutFingerprint: { type: String, select: false },
    items: { type: [orderItemSchema], required: true, validate: (v) => v.length > 0 },
    shippingAddress: { type: shippingAddressSchema, required: true },

    itemsTotal: { type: Number, required: true },
    shippingFee: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    couponCode: { type: String, uppercase: true, trim: true },
    paymentExpiresAt: Date,
    paymentExpiryClaimedAt: Date,
    razorpayOrderCreatingUntil: Date,
    stockReleasedAt: Date,
    restockedAt: Date,
    needsRefund: { type: Boolean, default: false },
    refundId: String,
    refundStatus: { type: String, enum: ["not_required", "pending", "processing", "processed", "failed"], default: "not_required" },
    trackingNumber: String,
    trackingUrl: String,
    shippingProvider: String,
    shippedAt: Date,
    deliveredAt: Date,
    returnRequest: {
      status: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" },
      reason: { type: String, maxlength: 1000 },
      requestedAt: Date,
      reviewedAt: Date,
      adminNote: { type: String, maxlength: 1000 },
    },
    total: { type: Number, required: true },

    paymentMethod: { type: String, enum: ["cod", "razorpay"], required: true },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },
    razorpay: {
      orderId: String,
      paymentId: String,
      signature: String,
    },

    status: {
      type: String,
      enum: ["pending_payment", "processing", "shipped", "delivered", "cancelled", "returned"],
      default: "pending_payment",
    },
  },
  { timestamps: true, optimisticConcurrency: true }
);

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ user: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
orderSchema.index({ createdAt: -1, paymentStatus: 1, status: 1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ "razorpay.orderId": 1 }, { sparse: true });
orderSchema.index({ status: 1, paymentStatus: 1, paymentExpiresAt: 1, paymentExpiryClaimedAt: 1 });

export const Order = mongoose.model("Order", orderSchema);
