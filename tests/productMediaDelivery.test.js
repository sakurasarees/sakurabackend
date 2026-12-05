import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("product media persists Cloudinary responsive variants and media metadata", () => {
  const upload = fs.readFileSync(new URL("../src/modules/product/upload.js", import.meta.url), "utf8");
  const controller = fs.readFileSync(new URL("../src/modules/product/product.controller.js", import.meta.url), "utf8");
  const model = fs.readFileSync(new URL("../src/modules/product/product.model.js", import.meta.url), "utf8");
  for (const variant of ["thumbnail", "small", "medium", "large"]) assert.match(upload, new RegExp(`${variant}: cloudinary\\.url`));
  assert.match(controller, /variants: item\.variants/);
  assert.match(model, /variants: \{ thumbnail: String, small: String, medium: String, large: String \}/);
  assert.match(upload, /posterUrl: cloudinary\.url/);
});
