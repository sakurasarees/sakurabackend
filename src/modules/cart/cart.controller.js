import { Cart } from "./cart.model.js";
import { Product } from "../product/product.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { effectiveProductPrice } from "../../utils/commerce.js";

const getOrCreateCart = async (userId) => Cart.findOneAndUpdate(
  { user: userId }, { $setOnInsert: { user: userId, items: [] } },
  { new: true, upsert: true, setDefaultsOnInsert: true }
);
const effectivePrice = effectiveProductPrice;

export const getCart = catchAsync(async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  await cart.populate("items.product");
  cart.items = cart.items.filter((item) => item.product?.isActive);
  for (const item of cart.items) {
    item.title = item.product.title;
    item.price = effectivePrice(item.product);
    item.image = item.product.images?.[0]?.url || "";
  }
  await cart.save();
  res.json({ cart });
});

export const addItem = catchAsync(async (req, res) => {
  const { productId, quantity = 1 } = req.body;
  const product = await Product.findOne({ _id: productId, isActive: true });
  if (!product) throw ApiError.notFound("Product not found");
  const cart = await getOrCreateCart(req.user._id);
  const existing = cart.items.find((item) => item.product.toString() === productId);
  if (!existing && cart.items.length >= 50) throw ApiError.badRequest("A cart can contain at most 50 different products");
  const nextQuantity = (existing?.quantity || 0) + quantity;
  if (nextQuantity > 10) throw ApiError.badRequest("Maximum 10 units per product are allowed");
  if (product.stock < nextQuantity) throw ApiError.badRequest("Not enough stock available");
  const price = effectivePrice(product);
  if (existing) Object.assign(existing, { quantity: nextQuantity, price, title: product.title, image: product.images?.[0]?.url || "" });
  else cart.items.push({ product: product._id, title: product.title, image: product.images?.[0]?.url || "", price, quantity });
  await cart.save();
  res.status(201).json({ cart });
});

export const updateItem = catchAsync(async (req, res) => {
  const { quantity } = req.body;
  if (quantity < 1 || quantity > 10) throw ApiError.badRequest("Quantity must be between 1 and 10");
  const cart = await getOrCreateCart(req.user._id);
  const item = cart.items.find((entry) => entry.product.toString() === req.params.productId);
  if (!item) throw ApiError.notFound("Item not in cart");
  const product = await Product.findOne({ _id: item.product, isActive: true });
  if (!product || product.stock < quantity) throw ApiError.badRequest("Not enough stock available");
  item.quantity = quantity;
  item.price = effectivePrice(product);
  item.title = product.title;
  item.image = product.images?.[0]?.url || "";
  await cart.save();
  res.json({ cart });
});

export const removeItem = catchAsync(async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  cart.items = cart.items.filter((item) => item.product.toString() !== req.params.productId);
  await cart.save();
  res.json({ cart });
});
export const clearCart = catchAsync(async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  cart.items = [];
  await cart.save();
  res.json({ cart });
});
