import { Router } from "express";
import * as ctrl from "./shipping.controller.js";
const router = Router();
router.get("/quote/:pincode", ctrl.quoteShipping);
export default router;
