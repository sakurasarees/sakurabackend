// Seeds an admin user and a handful of sample sarees so the app isn't
// empty on first run. Usage: npm run seed
import { env } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { logger } from "../src/config/logger.js";
import { User } from "../src/modules/auth/user.model.js";
import { Product } from "../src/modules/product/product.model.js";

const sampleProducts = [
  {
    title: "Banarasi Silk Saree - Royal Maroon",
    description: "Handwoven Banarasi silk saree with intricate zari work, perfect for weddings.",
    category: "banarasi",
    fabric: "Silk",
    color: "Maroon",
    price: 8999,
    discountPrice: 6999,
    stock: 15,
    isFeatured: true,
    images: [],
  },
  {
    title: "Chanderi Cotton Saree - Sakura Pink",
    description: "Lightweight Chanderi cotton saree with delicate floral motifs, ideal for daily wear.",
    category: "cotton",
    fabric: "Cotton",
    color: "Pink",
    price: 2499,
    stock: 30,
    isFeatured: true,
    images: [],
  },
  {
    title: "Georgette Party Wear Saree - Ivory",
    description: "Elegant georgette saree with sequin embroidery, designed for evening events.",
    category: "georgette",
    fabric: "Georgette",
    color: "Ivory",
    price: 4599,
    stock: 20,
    images: [],
  },
];

const run = async () => {
  if (env.NODE_ENV === "production") throw new Error("Seed script is disabled in production");
  await connectDB();

  const adminEmail = env.SEED_ADMIN_EMAIL;
  let admin = await User.findOne({ email: adminEmail });
  if (!admin) {
    admin = await User.create({
      name: "Sakura Admin",
      email: adminEmail,
      password: env.SEED_ADMIN_PASSWORD,
      role: "admin",
    });
    logger.info({ email: adminEmail }, "Seed admin created; password is configured through environment variables");
  } else {
    logger.info("Admin already exists — skipping");
  }

  for (const p of sampleProducts) {
    const slug = p.title
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-")
      .concat("-", Math.random().toString(36).slice(2, 7));

    const exists = await Product.findOne({ title: p.title });
    if (!exists) {
      await Product.create({ ...p, slug });
      logger.info(`✅ Seeded product: ${p.title}`);
    }
  }

  await disconnectDB();
  logger.info("🌸 Seed complete");
  process.exit(0);
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
