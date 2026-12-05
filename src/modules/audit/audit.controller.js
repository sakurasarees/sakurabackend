import { AuditLog } from "./auditLog.model.js";
import { catchAsync } from "../../utils/catchAsync.js";
export const listAuditLogs = catchAsync(async (req, res) => {
  const page = Math.max(1, Math.min(Number(req.query.page) || 1, 10000));
  const limit = Math.max(1, Math.min(Number(req.query.limit) || 50, 100));
  const [logs, total] = await Promise.all([
    AuditLog.find().populate("actor", "name email").sort("-createdAt").skip((page - 1) * limit).limit(limit).lean(),
    AuditLog.countDocuments(),
  ]);
  res.json({ logs, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});
