import { Router } from "express";
import * as ctrl from "./product.controller.js";
import { validate } from "../../middleware/validate.js";
import { protect, restrictTo } from "../../middleware/auth.js";
import { auditAdminAction } from "../../middleware/audit.js";
import { uploadLimiter } from "../../middleware/security.js";
import { upload, processMediaUploads, cleanupTempFilesOnError } from "./upload.js";
import { createProductSchema, updateProductSchema, listProductsQuerySchema } from "./product.validation.js";

const router = Router();
const mediaUpload = upload.fields([{ name: "images", maxCount: 5 }, { name: "videos", maxCount: 2 }]);
router.get("/", validate({ query: listProductsQuerySchema }), ctrl.listProducts);
router.get("/:id", ctrl.getProduct);
router.post("/", protect, restrictTo("admin"), auditAdminAction("product.create"), uploadLimiter, mediaUpload, validate({ body: createProductSchema }), processMediaUploads, ctrl.createProduct, cleanupTempFilesOnError);
router.patch("/:id", protect, restrictTo("admin"), auditAdminAction("product.update"), uploadLimiter, mediaUpload, validate({ body: updateProductSchema }), processMediaUploads, ctrl.updateProduct, cleanupTempFilesOnError);
router.delete("/:id", protect, restrictTo("admin"), auditAdminAction("product.archive"), ctrl.deleteProduct);
router.delete("/:id/media/:mediaId", protect, restrictTo("admin"), auditAdminAction("product.media.remove"), ctrl.removeProductMedia);
export default router;
