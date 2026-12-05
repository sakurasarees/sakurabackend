import { Notification } from "./notification.model.js";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

export const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "\'": "&#39;" })[char]);

export const enqueueEmail = async ({ dedupeKey, recipient, subject, html }, session = null) => {
  if (!recipient) return;
  await Notification.updateOne({ dedupeKey }, { $setOnInsert: { dedupeKey, recipient, subject, html, status: "pending", nextAttemptAt: new Date() } }, { upsert: true, ...(session ? { session } : {}) });
};

export const processNotificationBatch = async (batchSize = 10) => {
  if (!env.RESEND_API_KEY) return;
  for (let index = 0; index < batchSize; index += 1) {
    const now = new Date();
    const job = await Notification.findOneAndUpdate({
      status: "pending", nextAttemptAt: { $lte: now },
      $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
    }, { $set: { lockedUntil: new Date(now.getTime() + 60000) } }, { new: true, sort: { createdAt: 1 } });
    if (!job) break;
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [job.recipient], subject: job.subject, html: job.html }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
      await Notification.updateOne({ _id: job._id }, { $set: { status: "sent", sentAt: new Date(), lockedUntil: null, lastError: null } });
    } catch (error) {
      const attempts = job.attempts + 1;
      await Notification.updateOne({ _id: job._id }, { $set: { attempts, status: attempts >= 8 ? "failed" : "pending", nextAttemptAt: new Date(Date.now() + Math.min(60 * 60 * 1000, 1000 * (2 ** attempts))), lockedUntil: null, lastError: String(error.message || error).slice(0, 500) } });
      logger.error({ err: error, notificationId: job._id }, "Notification delivery failed");
    }
  }
};
