import mongoose from "mongoose";

const mediaSchema = new mongoose.Schema({
  url: { type: String, required: true },
  publicId: { type: String },
  type: { type: String, enum: ["image", "video"], default: "image" },
  resourceType: { type: String, enum: ["image", "video"], default: "image" },
  format: String,
  posterUrl: String,
  variants: { thumbnail: String, small: String, medium: String, large: String },
  width: Number,
  height: Number,
  duration: Number,
  alt: { type: String, maxlength: 200 },
}, { _id: true });

const productSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  slug: { type: String, required: true, unique: true, lowercase: true, index: true },
  description: { type: String, required: true, maxlength: 10000 },
  category: { type: String, required: true, enum: ["silk", "cotton", "banarasi", "chiffon", "georgette", "linen", "other"] },
  fabric: { type: String, trim: true, maxlength: 80 },
  color: { type: String, trim: true, maxlength: 80 },
  occasion: [{ type: String, trim: true, maxlength: 50 }],
  workType: { type: String, trim: true, maxlength: 80 },
  sareeLength: { type: String, trim: true, maxlength: 40 },
  blouseIncluded: { type: Boolean, default: false },
  blouseDetails: { type: String, maxlength: 500 },
  price: { type: Number, required: true, min: 0 },
  discountPrice: { type: Number, min: 0, validate: { validator(value) { return value == null || value < this.price; }, message: "Discount price must be lower than regular price" } },
  stock: { type: Number, required: true, min: 0, default: 0 },
  reservedStock: { type: Number, min: 0, default: 0 },
  lowStockThreshold: { type: Number, min: 0, default: 3 },
  sku: { type: String, unique: true, sparse: true, trim: true, uppercase: true },
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor", default: null },
  images: { type: [mediaSchema], default: [], validate: { validator: (items) => items.length <= 5, message: "A product can have at most 5 images" } },
  videos: { type: [mediaSchema], default: [], validate: { validator: (items) => items.length <= 2, message: "A product can have at most 2 videos" } },
  ratingsAverage: { type: Number, default: 0, min: 0, max: 5 },
  ratingsCount: { type: Number, default: 0 },
  isFeatured: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  seo: {
    metaTitle: { type: String, maxlength: 70 },
    metaDescription: { type: String, maxlength: 160 },
    canonicalUrl: String,
  },
}, { timestamps: true, optimisticConcurrency: true });

productSchema.index({ title: "text", description: "text", category: "text", fabric: "text", color: "text", sku: "text" });
productSchema.index({ isActive: 1, category: 1, price: 1, createdAt: -1 });
productSchema.index({ isActive: 1, fabric: 1, createdAt: -1 });
productSchema.index({ isActive: 1, color: 1, createdAt: -1 });
productSchema.index({ isActive: 1, isFeatured: 1, createdAt: -1 });
productSchema.index({ vendor: 1, isActive: 1 });
productSchema.virtual("effectivePrice").get(function () {
  return this.discountPrice && this.discountPrice < this.price ? this.discountPrice : this.price;
});
productSchema.set("toJSON", { virtuals: true });
export const Product = mongoose.model("Product", productSchema);
