import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (relativePath) => fs.readFileSync(new URL(relativePath, import.meta.url), "utf8");

test("email OTP login consumes the code with a conditional atomic update", () => {
  const source = read("../src/modules/otp/otp.controller.js");
  assert.match(source, /findOneAndUpdate\([\s\S]*consumedAt: null[\s\S]*expiresAt: \{ \$gt: new Date\(\) \}[\s\S]*\$set: \{ consumedAt: new Date\(\) \}/);
});

test("refund workflow claims processing state atomically", () => {
  const source = read("../src/modules/payment/payment.controller.js");
  assert.match(source, /Order\.findOneAndUpdate\([\s\S]*refundStatus: \{ \$nin: \["processing", "processed"\] \}[\s\S]*\$set: \{ refundStatus: "processing" \}/);
});

test("return request is guarded by a conditional atomic update", () => {
  const source = read("../src/modules/order/order.controller.js");
  assert.match(source, /Order\.findOneAndUpdate\([\s\S]*status: "delivered"[\s\S]*"returnRequest\.status": \{ \$nin: \["pending", "approved"\] \}/);
});

test("webhook raw request bytes are retained only for the Razorpay webhook", () => {
  const source = read("../src/app.js");
  assert.match(source, /if \(req\.originalUrl\?\.includes\("\/payments\/razorpay\/webhook"\)\) req\.rawBody = Buffer\.from\(buf\)/);
});
