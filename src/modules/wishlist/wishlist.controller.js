import { Wishlist } from "./wishlist.model.js";
import { Product } from "../product/product.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
const getOrCreate = async (user) => Wishlist.findOneAndUpdate({ user }, { $setOnInsert: { user, products: [] } }, { new: true, upsert: true, setDefaultsOnInsert: true });
export const getWishlist = catchAsync(async (req, res) => {
  const wishlist = await getOrCreate(req.user._id);
  await wishlist.populate({ path: "products", match: { isActive: true } });
  res.json({ wishlist });
});
export const addWishlistItem = catchAsync(async (req, res) => {
  const product = await Product.findOne({ _id: req.body.productId, isActive: true }).select("_id");
  if (!product) throw ApiError.notFound("Product not found");
  await Wishlist.updateOne({ user: req.user._id }, { $addToSet: { products: product._id } }, { upsert: true });
  const wishlist = await Wishlist.findOne({ user: req.user._id }).populate("products");
  res.json({ wishlist });
});
export const removeWishlistItem = catchAsync(async (req, res) => {
  await Wishlist.updateOne({ user: req.user._id }, { $pull: { products: req.params.productId } }, { upsert: true });
  const wishlist = await Wishlist.findOne({ user: req.user._id }).populate("products");
  res.json({ wishlist });
});
