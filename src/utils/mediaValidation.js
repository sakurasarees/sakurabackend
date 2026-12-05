export const ALLOWED_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]);
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export const matchesMediaSignature = (buffer, mime) => {
  if (!Buffer.isBuffer(buffer)) return false;
  if (mime === "image/jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mime === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/webp") return buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  if (mime === "video/mp4") return buffer.toString("ascii", 4, 8) === "ftyp" && !buffer.toString("ascii", 8, 12).startsWith("qt");
  if (mime === "video/quicktime") return buffer.toString("ascii", 4, 8) === "ftyp" && buffer.toString("ascii", 8, 12).startsWith("qt");
  if (mime === "video/webm") return buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  return false;
};

export const validateMediaCounts = (images, videos) => {
  if (!Number.isInteger(images) || !Number.isInteger(videos) || images < 0 || videos < 0) return false;
  return images <= 5 && videos <= 2;
};

export const maxBytesForMime = (mime) => mime.startsWith("image/") ? MAX_IMAGE_BYTES : mime.startsWith("video/") ? MAX_VIDEO_BYTES : 0;
