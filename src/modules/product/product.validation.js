import { z } from "zod";
const categoryEnum = ["silk", "cotton", "banarasi", "chiffon", "georgette", "linen", "other"];
const bool = z.preprocess((value) => value === "true" ? true : value === "false" ? false : value, z.boolean());
const productBaseSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(10).max(10000),
  category: z.enum(categoryEnum),
  fabric: z.string().max(80).optional(),
  color: z.string().max(80).optional(),
  occasion: z.union([z.string(), z.array(z.string())]).optional(),
  workType: z.string().max(80).optional(),
  sareeLength: z.string().max(40).optional(),
  blouseIncluded: bool.optional(),
  blouseDetails: z.string().max(500).optional(),
  price: z.coerce.number().positive().max(100000000),
  discountPrice: z.coerce.number().positive().max(100000000).optional(),
  stock: z.coerce.number().int().min(0).max(1000000).default(0),
  lowStockThreshold: z.coerce.number().int().min(0).max(100000).optional(),
  sku: z.string().trim().max(64).optional(),
  vendor: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  isFeatured: bool.optional(),
  seoMetaTitle: z.string().max(70).optional(),
  seoMetaDescription: z.string().max(160).optional(),
  removeMediaIds: z.string().max(2000).optional(),
  imageOrder: z.string().max(1000).optional(),
  videoOrder: z.string().max(500).optional(),
  clearDiscountPrice: z.preprocess((value) => value === "true" || value === true, z.boolean()).optional(),
  clearSku: z.preprocess((value) => value === "true" || value === true, z.boolean()).optional(),
  clearVendor: z.preprocess((value) => value === "true" || value === true, z.boolean()).optional(),
});
export const createProductSchema = productBaseSchema.refine((data) => !data.discountPrice || data.discountPrice < data.price, { message: "Discount price must be lower than regular price", path: ["discountPrice"] });
export const updateProductSchema = productBaseSchema.partial().refine((data) => data.discountPrice == null || data.price == null || data.discountPrice < data.price, { message: "Discount price must be lower than regular price", path: ["discountPrice"] });
export const listProductsQuerySchema = z.object({
  page: z.string().regex(/^\d{1,6}$/).optional(),
  limit: z.string().regex(/^\d{1,3}$/).optional(),
  sort: z.enum(["createdAt", "-createdAt", "price", "-price", "title", "-title", "ratingsAverage", "-ratingsAverage"]).optional(),
  fields: z.string().max(300).optional(),
  search: z.string().max(80).optional(),
  category: z.enum(categoryEnum).optional(),
  fabric: z.string().max(80).optional(),
  color: z.string().max(80).optional(),
  occasion: z.string().max(50).optional(),
  minPrice: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  maxPrice: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  featured: z.enum(["true", "false"]).optional(),
}).strict();
