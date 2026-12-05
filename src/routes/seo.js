import { Router } from "express";
import { Product } from "../modules/product/product.model.js";
import { env } from "../config/env.js";
const router = Router();
const xmlEscape = (value) => String(value).replace(/[<>&'\"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char]);
router.get("/", async (_req, res, next) => {
  try {
    const products = await Product.find({ isActive: true }).select("slug updatedAt").sort("updatedAt").limit(50000).lean();
    const base = env.PUBLIC_SITE_URL.replace(/\/$/, "");
    const urls = [
      { path: "/", updatedAt: null },
      { path: "/shop", updatedAt: null },
      ...products.map((product) => ({ path: `/product/${product.slug}`, updatedAt: product.updatedAt })),
    ];
    const body = urls.map(({ path: url, updatedAt }) => `<url><loc>${xmlEscape(`${base}${url}`)}</loc>${updatedAt ? `<lastmod>${new Date(updatedAt).toISOString()}</lastmod>` : ""}</url>`).join("");
    res.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400").type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`);
  } catch (error) { next(error); }
});
export default router;
