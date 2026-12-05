import test from "node:test";
import assert from "node:assert/strict";
import { matchesMediaSignature, validateMediaCounts, maxBytesForMime, ALLOWED_MEDIA_TYPES } from "../src/utils/mediaValidation.js";

test("media count limits enforce five images and two videos", () => {
  assert.equal(validateMediaCounts(5, 2), true);
  assert.equal(validateMediaCounts(6, 0), false);
  assert.equal(validateMediaCounts(0, 3), false);
  assert.equal(validateMediaCounts(-1, 0), false);
});

test("image signatures match declared content types", () => {
  assert.equal(matchesMediaSignature(Buffer.from([0xff, 0xd8, 0xff, 0x00]), "image/jpeg"), true);
  assert.equal(matchesMediaSignature(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), "image/png"), true);
  assert.equal(matchesMediaSignature(Buffer.from("RIFF0000WEBP"), "image/webp"), true);
  assert.equal(matchesMediaSignature(Buffer.from("<html>"), "image/jpeg"), false);
});

test("video signatures distinguish MP4, QuickTime and WebM", () => {
  assert.equal(matchesMediaSignature(Buffer.from("0000ftypisom"), "video/mp4"), true);
  assert.equal(matchesMediaSignature(Buffer.from("0000ftypqt  "), "video/quicktime"), true);
  assert.equal(matchesMediaSignature(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), "video/webm"), true);
  assert.equal(matchesMediaSignature(Buffer.from("not a video"), "video/mp4"), false);
});

test("upload allowlist and file-size limits are enforced", () => {
  assert.equal(ALLOWED_MEDIA_TYPES.has("image/svg+xml"), false);
  assert.equal(ALLOWED_MEDIA_TYPES.has("image/jpeg"), true);
  assert.equal(maxBytesForMime("image/jpeg"), 15 * 1024 * 1024);
  assert.equal(maxBytesForMime("video/mp4"), 100 * 1024 * 1024);
  assert.equal(maxBytesForMime("application/octet-stream"), 0);
});
