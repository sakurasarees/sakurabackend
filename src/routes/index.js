import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import productRoutes from "../modules/product/product.routes.js";
import cartRoutes from "../modules/cart/cart.routes.js";
import orderRoutes from "../modules/order/order.routes.js";
import paymentRoutes from "../modules/payment/payment.routes.js";
import vendorRoutes from "../modules/vendor/vendor.routes.js";
import wishlistRoutes from "../modules/wishlist/wishlist.routes.js";
import couponRoutes from "../modules/coupon/coupon.routes.js";
import reviewRoutes from "../modules/review/review.routes.js";
import shippingRoutes from "../modules/shipping/shipping.routes.js";
import otpRoutes from "../modules/otp/otp.routes.js";
import auditRoutes from "../modules/audit/audit.routes.js";
import mediaRoutes from "../modules/media/media.routes.js";
import analyticsRoutes from "../modules/analytics/analytics.routes.js";

const router = Router();

router.use("/auth", authRoutes);
router.use("/products", productRoutes);
router.use("/cart", cartRoutes);
router.use("/orders", orderRoutes);
router.use("/payments", paymentRoutes);
router.use("/vendors", vendorRoutes);
router.use("/wishlist", wishlistRoutes);
router.use("/coupons", couponRoutes);
router.use("/reviews", reviewRoutes);
router.use("/shipping", shippingRoutes);
router.use("/otp", otpRoutes);
router.use("/audit-logs", auditRoutes);
router.use("/media", mediaRoutes);
router.use("/admin/analytics", analyticsRoutes);

export default router;
