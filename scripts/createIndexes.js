import { connectDB } from "../src/config/db.js";
import { logger } from "../src/config/logger.js";
import { Product } from "../src/modules/product/product.model.js";
import { User } from "../src/modules/auth/user.model.js";
import { Cart } from "../src/modules/cart/cart.model.js";
import { Order } from "../src/modules/order/order.model.js";
import { Vendor } from "../src/modules/vendor/vendor.model.js";
import { Wishlist } from "../src/modules/wishlist/wishlist.model.js";
import { Coupon } from "../src/modules/coupon/coupon.model.js";
import { CouponRedemption } from "../src/modules/coupon/couponRedemption.model.js";
import { Review } from "../src/modules/review/review.model.js";
import { EmailOtp } from "../src/modules/otp/emailOtp.model.js";
import { MediaCleanup } from "../src/modules/media/mediaCleanup.model.js";
import { Notification } from "../src/modules/notification/notification.model.js";
import { PaymentWebhookEvent } from "../src/modules/payment/paymentWebhookEvent.model.js";
import { AuditLog } from "../src/modules/audit/auditLog.model.js";

const run = async () => {
  await connectDB();
  const models = [Product, User, Cart, Order, Vendor, Wishlist, Coupon, CouponRedemption, Review, EmailOtp, MediaCleanup, Notification, PaymentWebhookEvent, AuditLog];
  for (const model of models) {
    await model.createIndexes();
    logger.info({ model: model.modelName }, "Indexes ensured");
  }
  process.exit(0);
};
run().catch((error) => { logger.error({ err: error }, "Index creation failed"); process.exit(1); });
