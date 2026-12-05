import { Router } from "express";
import { z } from "zod";
import * as ctrl from "./cart.controller.js";
import { validate } from "../../middleware/validate.js";
import { protect } from "../../middleware/auth.js";

const router = Router();

router.use(protect); // every cart route requires an authenticated user

const addItemSchema = z.object({
  productId: z.string().regex(/^[a-f\d]{24}$/i),
  quantity: z.coerce.number().int().min(1).max(10).default(1),
});
const updateItemSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(10),
});

router.get("/", ctrl.getCart);
router.post("/items", validate({ body: addItemSchema }), ctrl.addItem);
router.patch("/items/:productId", validate({ body: updateItemSchema }), ctrl.updateItem);
router.delete("/items/:productId", ctrl.removeItem);
router.delete("/", ctrl.clearCart);

export default router;
