import crypto from "crypto";
import mongoose from "mongoose";
import { Product } from "./product.model.js";
import { Vendor } from "../vendor/vendor.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { cache } from "../../config/redis.js";
import { enqueueMediaCleanup } from "../media/mediaCleanup.service.js";
import { Order } from "../order/order.model.js";

const slugify = (title) => `${title.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 150)}-${crypto.randomBytes(3).toString("hex")}`;
const invalidateProducts = () => cache.del("products:*");
const toProductMedia = (items, type) => (items || []).filter((item) => item.type === type).map((item) => ({
  url: item.url, publicId: item.publicId, type, resourceType: item.resourceType, format: item.format, posterUrl: item.posterUrl, variants: item.variants, width: item.width, height: item.height, duration: item.duration,
}));

export const listProducts = catchAsync(async (req, res) => {
  const query = req.validatedQuery || req.query;
  const cacheKey = `products:${JSON.stringify(query)}`;
  const cached = await cache.get(cacheKey);
  if (cached) return res.json(cached);

  const filter = { isActive: true };
  if (query.category) filter.category = query.category;
  if (query.fabric) filter.fabric = query.fabric;
  if (query.color) filter.color = query.color;
  if (query.occasion) filter.occasion = query.occasion;
  if (query.featured) filter.isFeatured = query.featured === "true";
  if (query.minPrice || query.maxPrice) {
    filter.price = {};
    if (query.minPrice) filter.price.$gte = Number(query.minPrice);
    if (query.maxPrice) filter.price.$lte = Number(query.maxPrice);
  }
  if (query.search) filter.$text = { $search: query.search.trim().slice(0, 80) };

  const page = Math.max(1, Math.min(parseInt(query.page, 10) || 1, 100000));
  const limit = Math.max(1, Math.min(parseInt(query.limit, 10) || 20, 100));
  const allowedSort = new Set(["createdAt", "-createdAt", "price", "-price", "title", "-title", "ratingsAverage", "-ratingsAverage"]);
  const sort = allowedSort.has(query.sort) ? query.sort : "-createdAt";
  const allowedFields = new Set(["title", "slug", "description", "category", "fabric", "color", "occasion", "price", "discountPrice", "stock", "sku", "images", "videos", "ratingsAverage", "ratingsCount", "isFeatured", "createdAt"]);
  const fields = typeof query.fields === "string" ? query.fields.split(",").filter((field) => allowedFields.has(field)) : [];

  let find = Product.find(filter);
  if (fields.length) find = find.select(fields.join(" "));
  else find = find.select("-__v");
  if (query.search) find = find.select({ score: { $meta: "textScore" } }).sort({ score: { $meta: "textScore" } });
  else find = find.sort(sort.replace(",", " "));
  const [items, total] = await Promise.all([find.skip((page - 1) * limit).limit(limit).lean(), Product.countDocuments(filter)]);
  const payload = { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  await cache.set(cacheKey, payload, 45);
  res.json(payload);
});

export const getProduct = catchAsync(async (req, res) => {
  const identity = mongoose.isValidObjectId(req.params.id) ? [{ _id: req.params.id }] : [{ slug: req.params.id }];
  const product = await Product.findOne({ $or: identity, isActive: true }).lean();
  if (!product) throw ApiError.notFound("Product not found");
  res.json({ product });
});

export const createProduct = catchAsync(async (req, res) => {
  const media = req.uploadedMedia || [];
  try {
    if (req.body.vendor) {
      const vendor = await Vendor.findOne({ _id: req.body.vendor, isActive: true });
      if (!vendor) throw ApiError.badRequest("Selected vendor is unavailable");
    }
    const product = await Product.create({
      ...req.body,
      slug: slugify(req.body.title),
      occasion: typeof req.body.occasion === "string" ? req.body.occasion.split(",").map((v) => v.trim()).filter(Boolean) : req.body.occasion,
      seo: { metaTitle: req.body.seoMetaTitle, metaDescription: req.body.seoMetaDescription },
      images: toProductMedia(media, "image"),
      videos: toProductMedia(media, "video"),
    });
    await invalidateProducts();
    res.status(201).json({ product });
  } catch (error) {
    await enqueueMediaCleanup(media).catch(() => {});
    throw error;
  }
});

export const updateProduct = catchAsync(async (req, res) => {
  const product = await Product.findById(req.params.id);
  const media = req.uploadedMedia || [];
  if (!product) {
    await enqueueMediaCleanup(media).catch(() => {});
    throw ApiError.notFound("Product not found");
  }

  const { seoMetaTitle, seoMetaDescription, removeMediaIds, imageOrder, videoOrder, clearDiscountPrice, clearSku, clearVendor, ...updates } = req.body;
  let removeIds = [];
  let requestedImageOrder = null;
  let requestedVideoOrder = null;
  try {
    removeIds = removeMediaIds ? JSON.parse(removeMediaIds) : [];
    requestedImageOrder = imageOrder ? JSON.parse(imageOrder) : null;
    requestedVideoOrder = videoOrder ? JSON.parse(videoOrder) : null;
  } catch { await enqueueMediaCleanup(media); throw ApiError.badRequest("Invalid media update request"); }
  if (!Array.isArray(removeIds) || removeIds.length > 7 || new Set(removeIds).size !== removeIds.length || removeIds.some((id) => !mongoose.isValidObjectId(id))) {
    await enqueueMediaCleanup(media);
    throw ApiError.badRequest("Invalid media removal request");
  }
  const removedMedia = [...product.images.filter((item) => removeIds.includes(item._id.toString())), ...product.videos.filter((item) => removeIds.includes(item._id.toString()))];
  if (removedMedia.length !== removeIds.length) { await enqueueMediaCleanup(media); throw ApiError.badRequest("Media removal request contains an unknown item"); }
  const remainingImages = product.images.filter((item) => !removeIds.includes(item._id.toString()));
  const remainingVideos = product.videos.filter((item) => !removeIds.includes(item._id.toString()));
  if (remainingImages.length + media.filter((item) => item.type === "image").length > 5 || remainingVideos.length + media.filter((item) => item.type === "video").length > 2) {
    await enqueueMediaCleanup(media);
    throw ApiError.badRequest("A product can have at most 5 images and 2 videos");
  }

  if (updates.vendor) {
    const vendor = await Vendor.findOne({ _id: updates.vendor, isActive: true });
    if (!vendor) { await enqueueMediaCleanup(media); throw ApiError.badRequest("Selected vendor is unavailable"); }
  }
  product.images = remainingImages;
  product.videos = remainingVideos;
  Object.assign(product, updates);
  if (clearDiscountPrice) product.discountPrice = undefined;
  if (clearSku) product.sku = undefined;
  if (clearVendor) product.vendor = undefined;
  if (updates.title) product.slug = slugify(updates.title);
  if (typeof updates.occasion === "string") product.occasion = updates.occasion.split(",").map((value) => value.trim()).filter(Boolean);
  if (seoMetaTitle !== undefined || seoMetaDescription !== undefined) {
    product.seo = { ...(product.seo?.toObject?.() || product.seo || {}), ...(seoMetaTitle !== undefined ? { metaTitle: seoMetaTitle } : {}), ...(seoMetaDescription !== undefined ? { metaDescription: seoMetaDescription } : {}) };
  }
  product.images.push(...toProductMedia(media, "image"));
  product.videos.push(...toProductMedia(media, "video"));
  const reorder = (items, ids) => {
    if (!ids) return items;
    if (!Array.isArray(ids) || ids.length > items.length || new Set(ids).size !== ids.length || ids.some((id) => !mongoose.isValidObjectId(id))) throw ApiError.badRequest("Invalid media order");
    const byId = new Map(items.map((item) => [item._id.toString(), item]));
    if (ids.some((id) => !byId.has(id))) throw ApiError.badRequest("Media order contains an unknown item");
    const ordered = ids.map((id) => byId.get(id));
    const included = new Set(ids);
    return [...ordered, ...items.filter((item) => !included.has(item._id.toString()))];
  };
  try {
    product.images = reorder(product.images, requestedImageOrder);
    product.videos = reorder(product.videos, requestedVideoOrder);
  } catch (error) {
    await enqueueMediaCleanup(media).catch(() => {});
    throw error;
  }
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await product.save({ session });
      const hasHistoricalOrders = removedMedia.length ? await Order.exists({ "items.product": product._id }).session(session) : false;
      if (removedMedia.length && !hasHistoricalOrders) await enqueueMediaCleanup(removedMedia, session);
    });
  } catch (error) {
    await enqueueMediaCleanup(media).catch(() => {});
    throw error;
  } finally {
    await session.endSession();
  }
  await invalidateProducts();
  res.json({ product });
});

export const deleteProduct = catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const product = await Product.findById(req.params.id).session(session);
      if (!product) throw ApiError.notFound("Product not found");
      product.isActive = false;
      await product.save({ session });
      const hasHistoricalOrders = await Order.exists({ "items.product": product._id }).session(session);
      if (!hasHistoricalOrders) await enqueueMediaCleanup([...product.images, ...product.videos], session);
    });
  } finally { await session.endSession(); }
  await invalidateProducts();
  res.json({ message: "Product archived" });
});

export const removeProductMedia = catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  let product;
  try {
    await session.withTransaction(async () => {
      product = await Product.findById(req.params.id).session(session);
      if (!product) throw ApiError.notFound("Product not found");
      const image = product.images.id(req.params.mediaId);
      const video = product.videos.id(req.params.mediaId);
      const media = image || video;
      if (!media) throw ApiError.notFound("Media not found");
      if (image && product.images.length <= 1) throw ApiError.badRequest("A product must retain at least one image");
      if (image) product.images.pull(req.params.mediaId);
      else product.videos.pull(req.params.mediaId);
      await product.save({ session });
      const hasHistoricalOrders = await Order.exists({ "items.product": product._id }).session(session);
      if (!hasHistoricalOrders) await enqueueMediaCleanup([media], session);
    });
  } finally { await session.endSession(); }
  await invalidateProducts();
  res.json({ product });
});
