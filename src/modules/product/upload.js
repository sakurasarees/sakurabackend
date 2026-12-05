import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { pipeline, Transform } from "stream";
import { env, isProd } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";
import { ALLOWED_MEDIA_TYPES, matchesMediaSignature, maxBytesForMime, validateMediaCounts } from "../../utils/mediaValidation.js";
import { MediaCleanup } from "../media/mediaCleanup.model.js";
import { logger } from "../../config/logger.js";

const tempDir = path.join(os.tmpdir(), "sakura-media-uploads");
fs.mkdirSync(tempDir, { recursive: true, mode: 0o700 });
fs.mkdirSync(path.resolve("public/uploads"), { recursive: true });

export const cloudinaryConfiguredFlag = Boolean(
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
);
if (cloudinaryConfiguredFlag) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

const allowed = ALLOWED_MEDIA_TYPES;
const storage = {
  _handleFile(req, file, callback) {
    const maxBytes = maxBytesForMime(file.mimetype);
    const extension = path.extname(file.originalname).toLowerCase().slice(0, 8);
    const filename = `${crypto.randomUUID()}${extension}`;
    const targetPath = path.join(tempDir, filename);
    const output = fs.createWriteStream(targetPath, { flags: "wx", mode: 0o600 });
    let size = 0;
    const limiter = new Transform({
      transform(chunk, _encoding, done) {
        size += chunk.length;
        if (size > maxBytes) return done(ApiError.badRequest("Uploaded file exceeds the allowed size for its media type"));
        done(null, chunk);
      },
    });
    pipeline(file.stream, limiter, output, (error) => {
      if (error) {
        fs.promises.unlink(targetPath).catch(() => {});
        return callback(error);
      }
      callback(null, { destination: tempDir, filename, path: targetPath, size });
    });
  },
  _removeFile(_req, file, callback) {
    fs.promises.unlink(file.path).then(() => callback(null), callback);
  },
};


export const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024, fieldSize: 16 * 1024, files: 7, fields: 30, parts: 40 },
  fileFilter: (_req, file, cb) => {
    if (!allowed.has(file.mimetype)) return cb(ApiError.badRequest("Unsupported media type"));
    cb(null, true);
  },
});

export const cleanupStaleTempUploads = async (maxAgeMs = 60 * 60 * 1000) => {
  const entries = await fs.promises.readdir(tempDir, { withFileTypes: true }).catch(() => []);
  const now = Date.now();
  await Promise.allSettled(entries.filter((entry) => entry.isFile()).map(async (entry) => {
    const filePath = path.join(tempDir, entry.name);
    const stat = await fs.promises.stat(filePath);
    if (now - stat.mtimeMs > maxAgeMs) await fs.promises.unlink(filePath);
  }));
};

export const cleanupTempFiles = async (files) => {
  const all = Array.isArray(files) ? files : Object.values(files || {}).flat();
  await Promise.allSettled(all.map((file) => file?.path ? fs.promises.unlink(file.path) : Promise.resolve()));
};

export const processMediaUploads = async (req, _res, next) => {
  const files = req.files || {};
  const images = files.images || [];
  const videos = files.videos || [];
  const result = [];
  try {
    if (!validateMediaCounts(images.length, videos.length)) throw ApiError.badRequest("A product can have at most 5 images and 2 videos");
    if (isProd && !cloudinaryConfiguredFlag) throw ApiError.internal("Media storage is not configured");
    for (const file of [...images, ...videos]) {
      const max = maxBytesForMime(file.mimetype);
      if (file.size > max) throw ApiError.badRequest(`${file.mimetype.startsWith("image/") ? "Image" : "Video"} exceeds the allowed file size`);
      const handle = await fs.promises.open(file.path, "r");
      const header = Buffer.alloc(16);
      await handle.read(header, 0, 16, 0);
      await handle.close();
      if (!matchesMediaSignature(header, file.mimetype)) throw ApiError.badRequest("File content does not match its declared media type");

      const type = file.mimetype.startsWith("image/") ? "image" : "video";
      if (cloudinaryConfiguredFlag) {
        const uploaded = await cloudinary.uploader.upload(file.path, {
          folder: "sakura/products",
          resource_type: type,
          allowed_formats: type === "image" ? ["jpg", "jpeg", "png", "webp"] : ["mp4", "webm", "mov"],
          ...(type === "image" ? { transformation: [{ width: 1600, height: 2000, crop: "limit", quality: "auto", fetch_format: "auto" }] } : { eager: [{ width: 720, height: 1280, crop: "limit", quality: "auto", fetch_format: "mp4" }], eager_async: true }),
        });
        result.push({
          type,
          url: uploaded.secure_url,
          publicId: uploaded.public_id,
          resourceType: type,
          format: uploaded.format,
          width: uploaded.width,
          height: uploaded.height,
          duration: uploaded.duration,
          ...(type === "image" ? {
            variants: {
              thumbnail: cloudinary.url(uploaded.public_id, { secure: true, resource_type: "image", transformation: [{ width: 240, height: 320, crop: "fill", quality: "auto", fetch_format: "auto" }] }),
              small: cloudinary.url(uploaded.public_id, { secure: true, resource_type: "image", transformation: [{ width: 480, crop: "limit", quality: "auto", fetch_format: "auto" }] }),
              medium: cloudinary.url(uploaded.public_id, { secure: true, resource_type: "image", transformation: [{ width: 900, crop: "limit", quality: "auto", fetch_format: "auto" }] }),
              large: cloudinary.url(uploaded.public_id, { secure: true, resource_type: "image", transformation: [{ width: 1800, crop: "limit", quality: "auto", fetch_format: "auto" }] }),
            },
          } : { posterUrl: cloudinary.url(uploaded.public_id, { resource_type: "video", format: "jpg", secure: true, transformation: [{ width: 720, height: 1280, crop: "limit", quality: "auto", fetch_format: "auto" }] }) }),
        });
      } else {
        const extensionByMime = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov" };
        const ext = extensionByMime[file.mimetype];
        const localName = `${crypto.randomUUID()}${ext}`;
        const target = path.resolve("public/uploads", localName);
        await fs.promises.copyFile(file.path, target);
        await fs.promises.unlink(file.path);
        result.push({ type, url: `/uploads/${localName}`, publicId: `local:${localName}`, resourceType: type, format: ext.slice(1) });
      }
    }
    req.uploadedMedia = result;
    await cleanupTempFiles(files);
    next();
  } catch (error) {
    if (result.length) {
      try {
        await MediaCleanup.bulkWrite(result.map((item) => ({
          updateOne: { filter: { publicId: item.publicId }, update: { $setOnInsert: { publicId: item.publicId, resourceType: item.resourceType || item.type, status: "pending", attempts: 0, nextAttemptAt: new Date() } }, upsert: true },
        })), { ordered: false });
      } catch (cleanupError) {
        logger.error({ err: cleanupError }, "Unable to persist cleanup for partially uploaded media");
      }
    }
    await cleanupTempFiles(files);
    next(error);
  }
};

export { cloudinary };

export const cleanupTempFilesOnError = (error, req, _res, next) => {
  const files = Object.values(req.files || {}).flat();
  const uploaded = req.uploadedMedia || [];
  const queueCleanup = uploaded.length ? MediaCleanup.bulkWrite(uploaded.map((item) => ({
    updateOne: {
      filter: { publicId: item.publicId },
      update: { $setOnInsert: { publicId: item.publicId, resourceType: item.resourceType || item.type, status: "pending", attempts: 0, nextAttemptAt: new Date() } },
      upsert: true,
    },
  })), { ordered: false }).catch((cleanupError) => logger.error({ err: cleanupError }, "Unable to queue media cleanup after request failure")) : Promise.resolve();
  Promise.allSettled([queueCleanup, cleanupTempFiles(files)]).finally(() => next(error));
};
