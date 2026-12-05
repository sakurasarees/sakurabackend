import { Router } from "express";
import { protect, restrictTo } from "../../middleware/auth.js";
import { getOverview } from "./analytics.controller.js";
const router = Router();
router.get("/overview", protect, restrictTo("admin"), getOverview);
export default router;
