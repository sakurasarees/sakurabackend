import { Vendor } from "./vendor.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
export const listVendors = catchAsync(async (_req, res) => res.json({ vendors: await Vendor.find({ isActive: true }).sort("name").lean() }));
export const createVendor = catchAsync(async (req, res) => {
  const vendor = await Vendor.create({ ...req.body, code: req.body.code.toUpperCase() });
  res.status(201).json({ vendor });
});
export const updateVendor = catchAsync(async (req, res) => {
  const vendor = await Vendor.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!vendor) throw ApiError.notFound("Vendor not found");
  res.json({ vendor });
});
export const archiveVendor = catchAsync(async (req, res) => {
  const vendor = await Vendor.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!vendor) throw ApiError.notFound("Vendor not found");
  res.json({ vendor });
});
