import mongoose from "mongoose";
import crypto from "crypto";
import { Order } from "./order.model.js";
import { Cart } from "../cart/cart.model.js";
import { Product } from "../product/product.model.js";
import { User } from "../auth/user.model.js";
import { Coupon } from "../coupon/coupon.model.js";
import { CouponRedemption } from "../coupon/couponRedemption.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { createRazorpayOrder } from "../payment/razorpay.js";
import { ApiFeatures } from "../../utils/apiFeatures.js";
import { env, isProd } from "../../config/env.js";
import { calculateCouponDiscount, calculateShippingFee, isValidIndianPincode } from "../../utils/commerce.js";
import { enqueueEmail, escapeHtml } from "../notification/notification.service.js";

const shippingFor = (subtotal) => calculateShippingFee({ subtotal, fee: env.SHIPPING_FEE_RUPEES, freeThreshold: env.FREE_SHIPPING_THRESHOLD_RUPEES });
const activeCoupon = async (code, session) => {
  if (!code) return null;
  const now = new Date();
  const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true, $and: [
    { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
    { $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }] },
  ] }).session(session);
  if (!coupon) throw ApiError.badRequest("Coupon is invalid or expired");
  return coupon;
};

export const createOrder = catchAsync(async (req, res) => {
  const { addressId, paymentMethod, couponCode } = req.body;
  const user = await User.findById(req.user._id);
  const idempotencyKey = req.get("Idempotency-Key");
  if (!idempotencyKey || !/^[a-f\d-]{36}$/i.test(idempotencyKey)) throw ApiError.badRequest("A valid Idempotency-Key UUID header is required");
  const checkoutFingerprint = crypto.createHash("sha256").update(JSON.stringify({ addressId, paymentMethod, couponCode: couponCode || null })).digest("hex");
  const existingOrder = await Order.findOne({ user: user._id, idempotencyKey }).select("+idempotencyKey +checkoutFingerprint");
  if (existingOrder) {
    if (existingOrder.checkoutFingerprint !== checkoutFingerprint) throw ApiError.conflict("This checkout key was already used for a different order");
    if (existingOrder.paymentMethod === "cod" && existingOrder.status === "processing") return res.status(200).json({ order: existingOrder, razorpayOrder: null });
    if (existingOrder.paymentMethod === "razorpay" && existingOrder.status === "pending_payment" && existingOrder.razorpay?.orderId) {
      const { razorpay } = await import("../payment/razorpay.js");
      const gatewayOrder = await razorpay.orders.fetch(existingOrder.razorpay.orderId);
      return res.status(200).json({ order: existingOrder, razorpayOrder: gatewayOrder });
    }
    throw ApiError.conflict("This checkout attempt already created an order. Open the order details to continue payment.");
  }
  const address = user?.addresses.id(addressId);
  if (!address) throw ApiError.badRequest("Shipping address not found");
  const allowedPincodes = new Set(env.SERVICEABLE_PINCODES.split(",").map((v) => v.trim()).filter(Boolean));
  if (!isValidIndianPincode(address.postalCode)) throw ApiError.badRequest("A valid 6-digit delivery pincode is required");
  if (isProd && !allowedPincodes.size) throw ApiError.serviceUnavailable("Shipping serviceability is not configured");
  if (allowedPincodes.size && !allowedPincodes.has(address.postalCode)) throw ApiError.badRequest("Delivery is not available at this pincode");

  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      const cart = await Cart.findOne({ user: req.user._id }).session(session);
      if (!cart?.items?.length) throw ApiError.badRequest("Your cart is empty");
      const orderItems = [];
      let itemsTotalPaise = 0;

      for (const cartItem of cart.items) {
        const product = await Product.findOneAndUpdate(
          { _id: cartItem.product, isActive: true, stock: { $gte: cartItem.quantity } },
          { $inc: { stock: -cartItem.quantity } },
          { new: false, session }
        );
        if (!product) throw ApiError.badRequest(`Insufficient stock or unavailable product: ${cartItem.title}`);
        const price = product.discountPrice && product.discountPrice < product.price ? product.discountPrice : product.price;
        const pricePaise = Math.round(price * 100);
        orderItems.push({ product: product._id, title: product.title, image: product.images?.[0]?.url, price: pricePaise / 100, quantity: cartItem.quantity });
        itemsTotalPaise += pricePaise * cartItem.quantity;
      }

      const itemsTotal = itemsTotalPaise / 100;
      const shippingFeePaise = Math.round(shippingFor(itemsTotal) * 100);
      const shippingFee = shippingFeePaise / 100;
      let discountAmount = 0;
      let coupon = null;
      if (couponCode) {
        coupon = await activeCoupon(couponCode, session);
        if (itemsTotal < coupon.minOrderAmount) throw ApiError.badRequest(`Minimum order amount is ₹${coupon.minOrderAmount}`);
        const priorUses = await CouponRedemption.countDocuments({ coupon: coupon._id, user: req.user._id }).session(session);
        if (priorUses >= coupon.perUserLimit) throw ApiError.badRequest("You have already used this coupon the maximum number of times");
        if (coupon.usageLimit) {
          const claimed = await Coupon.updateOne({ _id: coupon._id, usedCount: { $lt: coupon.usageLimit } }, { $inc: { usedCount: 1 } }, { session });
          if (claimed.modifiedCount !== 1) throw ApiError.badRequest("Coupon usage limit reached");
        } else {
          await Coupon.updateOne({ _id: coupon._id }, { $inc: { usedCount: 1 } }, { session });
        }
        discountAmount = calculateCouponDiscount({ subtotal: itemsTotal, type: coupon.type, value: coupon.value, maxDiscount: coupon.maxDiscount });
      }

      const discountAmountPaise = Math.round(discountAmount * 100);
      const total = Math.max(0, itemsTotalPaise + shippingFeePaise - discountAmountPaise) / 100;
      const [created] = await Order.create([{
        user: req.user._id,
        idempotencyKey,
        checkoutFingerprint,
        items: orderItems,
        shippingAddress: { line1: address.line1, line2: address.line2, city: address.city, state: address.state, postalCode: address.postalCode, country: address.country, phone: address.phone },
        itemsTotal, shippingFee, discountAmount, couponCode: coupon?.code, total,
        paymentMethod,
        paymentExpiresAt: paymentMethod === "razorpay" ? new Date(Date.now() + env.PAYMENT_HOLD_MINUTES * 60 * 1000) : undefined,
        status: paymentMethod === "cod" ? "processing" : "pending_payment",
      }], { session });
      order = created;
      if (coupon) await CouponRedemption.create([{ coupon: coupon._id, user: req.user._id, order: order._id, discountAmount }], { session });
      cart.items = [];
      await cart.save({ session });
    });
  } catch (error) {
    if (error?.code === 11000) {
      const duplicate = await Order.findOne({ user: user._id, idempotencyKey }).select("+idempotencyKey +checkoutFingerprint");
      if (duplicate && duplicate.checkoutFingerprint === checkoutFingerprint) {
        if (duplicate.paymentMethod === "cod" && duplicate.status === "processing") return res.status(200).json({ order: duplicate, razorpayOrder: null });
        if (duplicate.paymentMethod === "razorpay" && duplicate.status === "pending_payment" && duplicate.razorpay?.orderId) {
          const { razorpay } = await import("../payment/razorpay.js");
          const gatewayOrder = await razorpay.orders.fetch(duplicate.razorpay.orderId);
          return res.status(200).json({ order: duplicate, razorpayOrder: gatewayOrder });
        }
        throw ApiError.conflict("This checkout attempt is already being prepared. Please retry shortly.");
      }
    }
    throw error;
  } finally {
    await session.endSession();
  }

  let razorpayOrder = null;
  if (paymentMethod === "razorpay") {
    try {
      razorpayOrder = await createRazorpayOrder(order.total, order._id.toString());
      order.razorpay.orderId = razorpayOrder.id;
      await order.save();
    } catch (error) {
      // Compensate for a gateway failure: restore stock and cart, and cancel the pending order.
      const rollback = await mongoose.startSession();
      try {
        await rollback.withTransaction(async () => {
          const current = await Order.findOne({ _id: order._id, status: "pending_payment", paymentStatus: "pending" }).session(rollback);
          if (!current) return;
          for (const item of current.items) await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } }, { session: rollback });
          await Cart.findOneAndUpdate({ user: req.user._id }, { $set: { items: current.items.map((item) => ({ product: item.product, title: item.title, image: item.image, price: item.price, quantity: item.quantity })) } }, { upsert: true, session: rollback });
          current.status = "cancelled";
          current.paymentStatus = "failed";
          await current.save({ session: rollback });
          if (current.couponCode) {
            await Coupon.updateOne({ code: current.couponCode, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session: rollback });
            await CouponRedemption.deleteOne({ order: current._id }, { session: rollback });
          }
        });
      } finally { await rollback.endSession(); }
      throw error;
    }
  }
  await enqueueEmail({
    dedupeKey: `order-created:${order._id}`,
    recipient: user.email,
    subject: `Sakura order ${order._id.toString().slice(-8).toUpperCase()} received`,
    html: `<p>Thank you for shopping with Sakura.</p><p>Your order has been received. Current status: ${order.status.replaceAll("_", " ")}.</p><p>Order total: ₹${order.total.toFixed(2)}</p>`,
  }).catch(() => {});
  res.status(201).json({ order, razorpayOrder });
});

export const getMyOrders = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Order.find({ user: req.user._id }), req.query).sort().paginate();
  const [orders, total] = await Promise.all([features.query, Order.countDocuments({ user: req.user._id })]);
  res.json({ orders, pagination: { ...features.pagination, total } });
});

export const getOrder = catchAsync(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role !== "admin") filter.user = req.user._id;
  const order = await Order.findOne(filter);
  if (!order) throw ApiError.notFound("Order not found");
  res.json({ order });
});

export const cancelOrder = catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  let cancelled;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({ _id: req.params.id, user: req.user._id, status: { $in: ["pending_payment", "processing"] }, paymentStatus: { $ne: "paid" } }).session(session);
      if (!order) throw ApiError.badRequest("Order cannot be cancelled. Paid orders require a refund workflow.");
      order.status = "cancelled";
      order.stockReleasedAt = new Date();
      await order.save({ session });
      for (const item of order.items) await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } }, { session });
      if (order.couponCode) {
        await Coupon.updateOne({ code: order.couponCode, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session });
        await CouponRedemption.deleteOne({ order: order._id }, { session });
      }
      cancelled = order;
    });
  } finally { await session.endSession(); }
  const customer = await User.findById(cancelled.user).select("email name");
  await enqueueEmail({ dedupeKey: `order-cancelled:${cancelled._id}`, recipient: customer?.email, subject: "Sakura order cancelled", html: `<p>Hello ${escapeHtml(customer?.name || "there")}, your Sakura order ${cancelled._id.toString().slice(-8).toUpperCase()} has been cancelled.</p>` }).catch(() => {});
  res.json({ order: cancelled });
});

export const listAllOrders = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Order.find(), req.query).sort().paginate();
  const [orders, total] = await Promise.all([features.query.populate("user", "name email"), Order.countDocuments()]);
  res.json({ orders, pagination: { ...features.pagination, total } });
});

const transitions = {
  pending_payment: ["cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
  returned: [],
};
export const updateOrderStatus = catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      order = await Order.findById(req.params.id).session(session);
      if (!order) throw ApiError.notFound("Order not found");
      const previousStatus = order.status;
      const next = req.body.status;
      if (next !== order.status && !transitions[order.status]?.includes(next)) throw ApiError.badRequest(`Invalid order transition: ${order.status} → ${next}`);
      if (next === "shipped" && order.paymentMethod === "razorpay" && order.paymentStatus !== "paid") throw ApiError.badRequest("Payment must be captured before shipment");
      if (next === "cancelled") throw ApiError.badRequest("Use the cancellation workflow so inventory and payment remain consistent");
      if (next === "returned") throw ApiError.badRequest("Use the return request review workflow");
      order.status = next;
      if (req.body.trackingNumber !== undefined) order.trackingNumber = req.body.trackingNumber;
      if (req.body.trackingUrl !== undefined) order.trackingUrl = req.body.trackingUrl;
      if (req.body.shippingProvider !== undefined) order.shippingProvider = req.body.shippingProvider;
      if (next === "shipped" && previousStatus !== "shipped") order.shippedAt = new Date();
      if (next === "delivered" && previousStatus !== "delivered") order.deliveredAt = new Date();
      if (next === "returned" && order.paymentStatus === "paid") {
        order.needsRefund = true;
        order.refundStatus = "pending";
      }
      await order.save({ session });
    });
  } finally { await session.endSession(); }
  if (["shipped", "delivered", "returned"].includes(order.status)) {
    const customer = await User.findById(order.user).select("email name");
    await enqueueEmail({ dedupeKey: `order-${order.status}:${order._id}`, recipient: customer?.email, subject: `Sakura order update: ${order.status}`, html: `<p>Hello ${escapeHtml(customer?.name || "there")},</p><p>Your Sakura order is now ${order.status}.</p>${order.trackingNumber ? `<p>Tracking number: ${escapeHtml(order.trackingNumber)}</p>` : ""}` }).catch(() => {});
  }
  res.json({ order });
});


export const requestReturn = catchAsync(async (req, res) => {
  const now = new Date();
  const cutoff = new Date(now.getTime() - env.RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  // Conditional update prevents two concurrent requests from opening duplicate returns.
  const order = await Order.findOneAndUpdate({
    _id: req.params.id,
    user: req.user._id,
    status: "delivered",
    $or: [{ deliveredAt: { $gte: cutoff } }, { deliveredAt: null, updatedAt: { $gte: cutoff } }],
    "returnRequest.status": { $nin: ["pending", "approved"] },
  }, { $set: { returnRequest: { status: "pending", reason: req.body.reason, requestedAt: now } } }, { new: true });
  if (!order) {
    const existing = await Order.findOne({ _id: req.params.id, user: req.user._id }).select("status deliveredAt returnRequest");
    if (!existing) throw ApiError.notFound("Order not found");
    if (existing.status !== "delivered") throw ApiError.badRequest("Only delivered orders can be returned");
    if (["pending", "approved"].includes(existing.returnRequest?.status)) throw ApiError.conflict("A return request already exists");
    throw ApiError.badRequest("The return window has expired");
  }
  res.status(201).json({ order, message: "Return request submitted for review" });
});

export const listReturnRequests = catchAsync(async (_req, res) => {
  const orders = await Order.find({ "returnRequest.status": "pending" }).populate("user", "name email").sort("returnRequest.requestedAt").limit(100).lean();
  res.json({ orders });
});

export const reviewReturnRequest = catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      order = await Order.findOne({ _id: req.params.id, status: "delivered", "returnRequest.status": "pending" }).session(session);
      if (!order) throw ApiError.notFound("Pending return request not found");
      order.returnRequest.status = req.body.status;
      order.returnRequest.adminNote = req.body.adminNote;
      order.returnRequest.reviewedAt = new Date();
      if (req.body.status === "approved") {
        order.status = "returned";
        if (!order.restockedAt) {
          for (const item of order.items) await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } }, { session });
          order.restockedAt = new Date();
        }
        if (order.paymentStatus === "paid") { order.needsRefund = true; order.refundStatus = "pending"; }
      }
      await order.save({ session });
    });
  } finally { await session.endSession(); }
  const customer = await User.findById(order.user).select("email name");
  await enqueueEmail({ dedupeKey: `return-${order.returnRequest.status}:${order._id}`, recipient: customer?.email, subject: `Sakura return request ${order.returnRequest.status}`, html: `<p>Hello ${escapeHtml(customer?.name || "there")}, your return request for order ${order._id.toString().slice(-8).toUpperCase()} was ${order.returnRequest.status}.</p>` }).catch(() => {});
  res.json({ order });
});
