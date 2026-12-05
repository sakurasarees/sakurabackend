import { Router } from "express";
import * as ctrl from "./payment.controller.js";
import { protect, restrictTo } from "../../middleware/auth.js";
import { auditAdminAction } from "../../middleware/audit.js";

const router = Router();

router.post("/razorpay/verify", protect, ctrl.verifyRazorpayPayment);
router.post("/orders/:orderId/resume", protect, ctrl.resumeRazorpayPayment);
// Webhook must stay outside `protect` — Razorpay's servers call this, not a logged-in user.
router.post("/razorpay/webhook", ctrl.razorpayWebhook);
router.post("/orders/:orderId/refund", protect, restrictTo("admin"), auditAdminAction("payment.refund"), ctrl.refundOrder);

export default router;
