import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCouponDiscount,
  calculateShippingFee,
  effectiveProductPrice,
  isValidIndianPincode,
  safeHexEqual,
} from "../src/utils/commerce.js";

test("effectiveProductPrice uses a valid discount only", () => {
  assert.equal(effectiveProductPrice({ price: 1000, discountPrice: 750 }), 750);
  assert.equal(effectiveProductPrice({ price: 1000, discountPrice: 1200 }), 1000);
  assert.equal(effectiveProductPrice({ price: 1000 }), 1000);
});

test("percentage coupons respect max discount and subtotal", () => {
  assert.equal(calculateCouponDiscount({ subtotal: 1000, type: "percentage", value: 20, maxDiscount: 150 }), 150);
  assert.equal(calculateCouponDiscount({ subtotal: 100, type: "fixed", value: 250 }), 100);
});

test("shipping threshold is applied deterministically", () => {
  assert.equal(calculateShippingFee({ subtotal: 999, fee: 60, freeThreshold: 1000 }), 60);
  assert.equal(calculateShippingFee({ subtotal: 1000, fee: 60, freeThreshold: 1000 }), 0);
  assert.equal(calculateShippingFee({ subtotal: 1000, fee: 60, freeThreshold: 0 }), 60);
});

test("Indian pincode validation requires six digits", () => {
  assert.equal(isValidIndianPincode("273001"), true);
  assert.equal(isValidIndianPincode("27300"), false);
  assert.equal(isValidIndianPincode("27300A"), false);
  assert.equal(isValidIndianPincode(" 273001"), false);
});

test("hex signature comparison rejects malformed and mismatched values", () => {
  assert.equal(safeHexEqual("aabbcc", "aabbcc"), true);
  assert.equal(safeHexEqual("aabbcc", "aabbcd"), false);
  assert.equal(safeHexEqual("aabbcc", "aabb"), false);
  assert.equal(safeHexEqual("not-hex", "not-hex"), false);
  assert.equal(safeHexEqual(undefined, "aabbcc"), false);
});
