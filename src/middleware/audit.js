import { AuditLog } from "../modules/audit/auditLog.model.js";
import { logger } from "../config/logger.js";
export const auditAdminAction = (action) => (req, res, next) => {
  res.on("finish", () => {
    if (!req.user?._id || res.statusCode >= 400) return;
    AuditLog.create({
      actor: req.user._id,
      action,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      resourceId: req.params.id || req.params.orderId || undefined,
      statusCode: res.statusCode,
      ip: req.ip,
      userAgent: req.get("user-agent")?.slice(0, 300),
    }).catch((error) => logger.error({ err: error, action }, "Admin audit log write failed"));
  });
  next();
};
