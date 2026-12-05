import { Router } from "express";
import * as ctrl from "./auth.controller.js";
import { validate } from "../../middleware/validate.js";
import { protect } from "../../middleware/auth.js";
import { authLimiter, requireTrustedOrigin } from "../../middleware/security.js";
import {
  registerSchema,
  loginSchema,
  updateMeSchema,
  changePasswordSchema,
  addressSchema,
} from "./auth.validation.js";

const router = Router();

router.post("/register", authLimiter, validate({ body: registerSchema }), ctrl.register);
router.post("/login", authLimiter, validate({ body: loginSchema }), ctrl.login);
router.post("/refresh", authLimiter, requireTrustedOrigin, ctrl.refresh);
router.post("/logout", authLimiter, requireTrustedOrigin, ctrl.logout);

router.get("/me", protect, ctrl.getMe);
router.patch("/me", protect, validate({ body: updateMeSchema }), ctrl.updateMe);
router.patch(
  "/me/password",
  protect,
  validate({ body: changePasswordSchema }),
  ctrl.changePassword
);

router.post("/me/addresses", protect, validate({ body: addressSchema }), ctrl.addAddress);
router.delete("/me/addresses/:addressId", protect, ctrl.removeAddress);

export default router;
