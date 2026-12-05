import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_URL: z.string().url().default("http://localhost:5173"),
  PUBLIC_SITE_URL: z.string().url().optional().default("http://localhost:5173"),
  CORS_ORIGINS: z.string().optional().default(""),
  TRUST_PROXY: z.string().regex(/^(false|true|[0-9]+)$/).refine((value) => !/^\d+$/.test(value) || Number(value) <= 5, "TRUST_PROXY hop count must be between 0 and 5").default("false"),
  MONGO_URI: z.string().min(1, "MONGO_URI is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must contain at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must contain at least 32 characters"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("30d"),
  JWT_ISSUER: z.string().default("sakura-api"),
  JWT_AUDIENCE: z.string().default("sakura-storefront"),
  COOKIE_SAME_SITE: z.enum(["strict", "lax", "none"]).default("lax"),
  REDIS_URL: z.string().optional().default(""),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(""),
  CLOUDINARY_API_KEY: z.string().optional().default(""),
  CLOUDINARY_API_SECRET: z.string().optional().default(""),
  RAZORPAY_KEY_ID: z.string().optional().default(""),
  RAZORPAY_KEY_SECRET: z.string().optional().default(""),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(""),
  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().optional().default("Sakura <onboarding@resend.dev>"),
  PAYMENT_HOLD_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
  RETURN_WINDOW_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  SHIPPING_FEE_RUPEES: z.coerce.number().min(0).default(0),
  FREE_SHIPPING_THRESHOLD_RUPEES: z.coerce.number().min(0).default(0),
  SERVICEABLE_PINCODES: z.string().optional().default(""),
  SEED_ADMIN_EMAIL: z.string().email().optional().default("admin@sakura.com"),
  SEED_ADMIN_PASSWORD: z.string().min(12).optional().default("ChangeThisAdmin@12345"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const value = parsed.data;
if (value.NODE_ENV === "production") {
  const weak = ["change_this_to_a_long_random_string", "change_this_to_a_different_long_random_string"];
  if (weak.includes(value.JWT_SECRET) || weak.includes(value.JWT_REFRESH_SECRET) || value.JWT_SECRET === value.JWT_REFRESH_SECRET) {
    console.error("Production JWT secrets must be strong, unique, and independently generated.");
    process.exit(1);
  }
  const requiredProduction = [
    ["CLIENT_URL", value.CLIENT_URL.startsWith("https://")],
    ["PUBLIC_SITE_URL", value.PUBLIC_SITE_URL.startsWith("https://")],
    ["REDIS_URL", Boolean(value.REDIS_URL)],
    ["Cloudinary credentials", Boolean(value.CLOUDINARY_CLOUD_NAME && value.CLOUDINARY_API_KEY && value.CLOUDINARY_API_SECRET)],
    ["Razorpay credentials and webhook secret", Boolean(value.RAZORPAY_KEY_ID && value.RAZORPAY_KEY_SECRET && value.RAZORPAY_WEBHOOK_SECRET)],
    ["Resend email credentials", Boolean(value.RESEND_API_KEY)],
    ["Verified EMAIL_FROM sender", Boolean(value.EMAIL_FROM && !value.EMAIL_FROM.includes("onboarding@resend.dev"))],
    ["SERVICEABLE_PINCODES", Boolean(value.SERVICEABLE_PINCODES.trim())],
  ];
  const missing = requiredProduction.filter(([, configured]) => !configured).map(([name]) => name);
  if (missing.length) {
    console.error("Missing production configuration:", missing.join(", "));
    process.exit(1);
  }
  if (value.TRUST_PROXY === "true") {
    console.error("Do not trust every proxy in production. Set TRUST_PROXY to the exact trusted proxy hop count, or false.");
    process.exit(1);
  }
  if (value.COOKIE_SAME_SITE === "none" && !value.CLIENT_URL.startsWith("https://")) {
    console.error("SameSite=None cookies require HTTPS in production.");
    process.exit(1);
  }
  if (value.SEED_ADMIN_PASSWORD === "ChangeThisAdmin@12345") {
    console.error("SEED_ADMIN_PASSWORD must be changed before production deployment.");
    process.exit(1);
  }
}

export const env = value;
export const isProd = env.NODE_ENV === "production";
export const corsOrigins = [...new Set([env.CLIENT_URL, ...env.CORS_ORIGINS.split(",")]
  .map((origin) => origin.trim()).filter(Boolean).map((origin) => new URL(origin).origin))];
export const trustProxy = env.TRUST_PROXY === "true" ? true : env.TRUST_PROXY === "false" ? false : Number(env.TRUST_PROXY);
