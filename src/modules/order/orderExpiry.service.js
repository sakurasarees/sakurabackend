import mongoose from "mongoose";
import { Order } from "./order.model.js";
import { Product } from "../product/product.model.js";
import { Coupon } from "../coupon/coupon.model.js";
import { CouponRedemption } from "../coupon/couponRedemption.model.js";
import { logger } from "../../config/logger.js";

export const expirePendingPaymentOrders = async (batchSize = 20) => {
  for (let index = 0; index < batchSize; index += 1) {
    const now = new Date();
    const claimed = await Order.findOneAndUpdate({
      status: "pending_payment",
      paymentStatus: { $in: ["pending", "failed"] },
      paymentExpiresAt: { $lte: now },
      $or: [{ paymentExpiryClaimedAt: null }, { paymentExpiryClaimedAt: { $lte: now } }],
    }, { $set: { paymentExpiryClaimedAt: new Date(now.getTime() + 120000) } }, { new: true, sort: { paymentExpiresAt: 1 } });
    if (!claimed) break;

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const order = await Order.findOne({ _id: claimed._id, status: "pending_payment", paymentStatus: { $in: ["pending", "failed"] } }).session(session);
        if (!order) return;
        order.status = "cancelled";
        order.stockReleasedAt = new Date();
        order.paymentExpiryClaimedAt = null;
        await order.save({ session });
        for (const item of order.items) await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } }, { session });
        if (order.couponCode) {
          await Coupon.updateOne({ code: order.couponCode, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session });
          await CouponRedemption.deleteOne({ order: order._id }, { session });
        }
      });
    } catch (error) {
      await Order.updateOne({ _id: claimed._id, status: "pending_payment" }, { $set: { paymentExpiryClaimedAt: null } }).catch(() => {});
      logger.error({ err: error, orderId: claimed._id }, "Pending payment expiry failed");
    } finally { await session.endSession(); }
  }
};
