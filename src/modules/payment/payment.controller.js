import crypto from "crypto";
import { safeHexEqual } from "../../utils/commerce.js";
import { User } from "../auth/user.model.js";
import { enqueueEmail, escapeHtml } from "../notification/notification.service.js";
import { Order } from "../order/order.model.js";
import { PaymentWebhookEvent } from "./paymentWebhookEvent.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { env } from "../../config/env.js";
import { razorpay, createRazorpayOrder } from "./razorpay.js";

export const verifyRazorpayPayment = catchAsync(async (req, res) => {
  const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const order = await Order.findOne({ _id: orderId, user: req.user._id });
  if (!order) throw ApiError.notFound("Order not found");
  if (order.paymentStatus === "paid" && order.razorpay?.paymentId === razorpay_payment_id) return res.json({ message: "Payment already verified", order });
  if (order.paymentMethod !== "razorpay" || !["pending_payment", "cancelled"].includes(order.status) || order.razorpay?.orderId !== razorpay_order_id) throw ApiError.badRequest("Order/payment mismatch");
  const expected = crypto.createHmac("sha256", env.RAZORPAY_KEY_SECRET).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex");
  if (!safeHexEqual(expected, razorpay_signature)) throw ApiError.badRequest("Payment verification failed");
  if (!razorpay) throw ApiError.internal("Payment gateway is not configured");
  const payment = await razorpay.payments.fetch(razorpay_payment_id);
  if (payment.order_id !== razorpay_order_id || payment.currency !== "INR" || payment.amount !== Math.round(order.total * 100) || payment.status !== "captured") {
    throw ApiError.badRequest("Payment is not captured for the expected order amount");
  }
  order.paymentStatus = "paid";
  if (order.status === "cancelled") {
    order.needsRefund = true;
  } else {
    order.status = "processing";
  }
  order.razorpay.paymentId = razorpay_payment_id;
  order.razorpay.signature = razorpay_signature;
  await order.save();
  if (!order.needsRefund) {
    const customer = await User.findById(order.user).select("email name");
    await enqueueEmail({ dedupeKey: `payment-captured:${order._id}`, recipient: customer?.email, subject: "Sakura payment confirmed", html: `<p>Hello ${escapeHtml(customer?.name || "there")}, your payment for order ${order._id.toString().slice(-8).toUpperCase()} has been confirmed.</p>` }).catch(() => {});
  }
  res.json({ message: order.needsRefund ? "Payment was captured after order cancellation; refund review is required" : "Payment verified successfully", order });
});

export const razorpayWebhook = catchAsync(async (req, res) => {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw ApiError.internal("Razorpay webhook secret is not configured");
  const signature = req.headers["x-razorpay-signature"];
  const rawBody = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from("");
  const expected = crypto.createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex");
  if (!safeHexEqual(expected, signature)) return res.status(400).json({ message: "Invalid webhook signature" });

  const eventId = req.headers["x-razorpay-event-id"];
  if (!eventId || typeof eventId !== "string" || eventId.length > 160) return res.status(400).json({ message: "Missing webhook event id" });
  const now = new Date();
  let eventRecord;
  try {
    eventRecord = await PaymentWebhookEvent.create({ eventId, event: req.body.event || "unknown", status: "processing", lockedUntil: new Date(now.getTime() + 60000) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    eventRecord = await PaymentWebhookEvent.findOneAndUpdate(
      { eventId, $or: [{ status: "failed" }, { status: "processing", lockedUntil: { $lte: now } }] },
      { $set: { status: "processing", lockedUntil: new Date(now.getTime() + 60000), lastError: null } },
      { new: true }
    );
    if (!eventRecord) {
      const existing = await PaymentWebhookEvent.findOne({ eventId }).select("status");
      return res.json({ received: true, duplicate: true, status: existing?.status || "unknown" });
    }
  }

  try {
    const event = req.body;
    if (event.event === "payment.captured") {
      const payment = event.payload?.payment?.entity;
      if (payment?.order_id && payment?.id && payment.currency === "INR") {
        const order = await Order.findOne({ "razorpay.orderId": payment.order_id, total: payment.amount / 100 });
        if (order && order.paymentStatus !== "paid") {
          if (order.status === "pending_payment") {
            order.paymentStatus = "paid";
            order.status = "processing";
          } else if (order.status === "cancelled") {
            order.paymentStatus = "paid";
            order.needsRefund = true;
          }
          order.razorpay.paymentId = payment.id;
          await order.save();
          if (!order.needsRefund) {
            const customer = await User.findById(order.user).select("email name");
            await enqueueEmail({ dedupeKey: `payment-captured:${order._id}`, recipient: customer?.email, subject: "Sakura payment confirmed", html: `<p>Hello ${escapeHtml(customer?.name || "there")}, your payment for order ${order._id.toString().slice(-8).toUpperCase()} has been confirmed.</p>` }).catch(() => {});
          }
        }
      }
    } else if (event.event === "payment.failed") {
      const payment = event.payload?.payment?.entity;
      if (payment?.order_id) await Order.updateOne({ "razorpay.orderId": payment.order_id, paymentStatus: "pending" }, { $set: { paymentStatus: "failed" } });
    }
    eventRecord.status = "processed";
    eventRecord.processedAt = new Date();
    eventRecord.lockedUntil = null;
    await eventRecord.save();
    res.json({ received: true });
  } catch (error) {
    await PaymentWebhookEvent.updateOne({ _id: eventRecord._id }, { $set: { status: "failed", lockedUntil: null, lastError: String(error.message || error).slice(0, 500) } });
    throw error;
  }
});


export const resumeRazorpayPayment = catchAsync(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.orderId, user: req.user._id, status: "pending_payment", paymentMethod: "razorpay", paymentStatus: { $in: ["pending", "failed"] }, paymentExpiresAt: { $gt: new Date() } });
  if (!order) throw ApiError.badRequest("This order is no longer eligible for payment");
  if (!razorpay) throw ApiError.serviceUnavailable("Payment gateway is not configured");
  let razorpayOrder;
  if (order.razorpay?.orderId) {
    razorpayOrder = await razorpay.orders.fetch(order.razorpay.orderId);
  } else {
    const now = new Date();
    const claim = await Order.findOneAndUpdate({
      _id: order._id,
      status: "pending_payment",
      $and: [
        { $or: [{ razorpayOrderCreatingUntil: null }, { razorpayOrderCreatingUntil: { $lte: now } }] },
        { $or: [{ "razorpay.orderId": null }, { "razorpay.orderId": { $exists: false } }] },
      ],
    }, { $set: { razorpayOrderCreatingUntil: new Date(now.getTime() + 60000) } }, { new: true });
    if (!claim) throw ApiError.conflict("Payment setup is already in progress. Please retry shortly.");
    try {
      razorpayOrder = await createRazorpayOrder(order.total, order._id.toString());
      await Order.updateOne({ _id: order._id, status: "pending_payment" }, { $set: { "razorpay.orderId": razorpayOrder.id }, $unset: { razorpayOrderCreatingUntil: 1 } });
    } catch (error) {
      await Order.updateOne({ _id: order._id }, { $unset: { razorpayOrderCreatingUntil: 1 } }).catch(() => {});
      throw error;
    }
  }
  const latestOrder = await Order.findById(order._id);
  if (!latestOrder || latestOrder.status !== "pending_payment") throw ApiError.conflict("Order expired while preparing payment. Please contact support if you were charged.");
  res.json({ order: latestOrder, razorpayOrder });
});

export const refundOrder = catchAsync(async (req, res) => {
  // Atomically claim the refund so two admin requests cannot issue duplicate refunds.
  const order = await Order.findOneAndUpdate(
    {
      _id: req.params.orderId,
      paymentMethod: "razorpay",
      paymentStatus: "paid",
      status: { $in: ["cancelled", "returned"] },
      refundStatus: { $nin: ["processing", "processed"] },
      "razorpay.paymentId": { $exists: true, $ne: null },
    },
    { $set: { refundStatus: "processing" } },
    { new: true }
  );
  if (!order) {
    const existing = await Order.findById(req.params.orderId);
    if (!existing) throw ApiError.notFound("Order not found");
    if (existing.paymentStatus === "refunded" || existing.refundStatus === "processed") {
      return res.json({ order: existing, message: "Refund already processed" });
    }
    if (existing.refundStatus === "processing") throw ApiError.conflict("A refund is already being processed or reconciled");
    throw ApiError.badRequest("Only paid cancelled or returned orders can be refunded");
  }
  if (!razorpay) {
    await Order.updateOne({ _id: order._id, refundStatus: "processing" }, { $set: { refundStatus: "failed" } });
    throw ApiError.serviceUnavailable("Payment gateway refund is not configured");
  }

  let refund;
  try {
    refund = await razorpay.payments.refund(order.razorpay.paymentId, {
      amount: Math.round(order.total * 100),
      notes: { sakuraOrderId: order._id.toString() },
    });
  } catch (error) {
    // A timeout is ambiguous: keep the claim in processing and reconcile with Razorpay
    // before retrying. Only an explicit provider rejection is marked failed.
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      await Order.updateOne({ _id: order._id, refundStatus: "processing" }, { $set: { refundStatus: "failed" } });
    }
    throw error;
  }

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, refundStatus: "processing" },
    { $set: { refundId: refund.id, refundStatus: "processed", paymentStatus: "refunded", needsRefund: false } },
    { new: true }
  );
  if (!updated) throw ApiError.conflict("Refund was submitted but order state needs reconciliation");
  res.json({ order: updated, refund });
});
