import { Router } from "express";
import * as ctrl from "./order.controller.js";
import { validate } from "../../middleware/validate.js";
import { protect, restrictTo } from "../../middleware/auth.js";
import { auditAdminAction } from "../../middleware/audit.js";
import { createOrderSchema, updateOrderStatusSchema, returnRequestSchema, reviewReturnSchema } from "./order.validation.js";

const router = Router();

router.use(protect);

router.post("/", validate({ body: createOrderSchema }), ctrl.createOrder);
router.get("/me", ctrl.getMyOrders);
router.get("/:id", ctrl.getOrder);
router.post("/:id/cancel", ctrl.cancelOrder);
router.post("/:id/return-request", validate({ body: returnRequestSchema }), ctrl.requestReturn);

// Admin
router.get("/", restrictTo("admin"), ctrl.listAllOrders);
router.get("/returns/pending", restrictTo("admin"), ctrl.listReturnRequests);
router.patch("/:id/return-request", restrictTo("admin"), auditAdminAction("order.return.review"), validate({ body: reviewReturnSchema }), ctrl.reviewReturnRequest);
router.patch(
  "/:id/status",
  restrictTo("admin"),
  auditAdminAction("order.status.update"),
  validate({ body: updateOrderStatusSchema }),
  ctrl.updateOrderStatus
);

export default router;
