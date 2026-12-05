import { Router } from "express";
import { protect, restrictTo } from "../../middleware/auth.js";
import { auditAdminAction } from "../../middleware/audit.js";
import { listFailedMediaCleanup, retryMediaCleanup } from "./media.controller.js";
const router = Router();
router.use(protect, restrictTo("admin"));
router.get("/cleanup/failed", listFailedMediaCleanup);
router.post("/cleanup/:id/retry", auditAdminAction("media.cleanup.retry"), retryMediaCleanup);
export default router;
