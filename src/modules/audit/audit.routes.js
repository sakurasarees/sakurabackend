import { Router } from "express";
import { protect, restrictTo } from "../../middleware/auth.js";
import { listAuditLogs } from "./audit.controller.js";
const router = Router();
router.get("/", protect, restrictTo("admin"), listAuditLogs);
export default router;
