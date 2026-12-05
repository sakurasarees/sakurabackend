import { MediaCleanup } from "./mediaCleanup.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
export const listFailedMediaCleanup = catchAsync(async (_req, res) => {
  const jobs = await MediaCleanup.find({ status: "failed" }).sort("-updatedAt").limit(100).lean();
  res.json({ jobs });
});
export const retryMediaCleanup = catchAsync(async (req, res) => {
  const job = await MediaCleanup.findOneAndUpdate({ _id: req.params.id, status: "failed" }, { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date(), lockedUntil: null, lastError: null } }, { new: true });
  if (!job) throw ApiError.notFound("Failed media cleanup job not found");
  res.json({ job, message: "Cleanup job queued for retry" });
});
