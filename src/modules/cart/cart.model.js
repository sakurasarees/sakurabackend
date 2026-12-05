import mongoose from "mongoose";

const cartItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    title: String,
    image: String,
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
  },
  { _id: false }
);

const cartSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true }
);

cartSchema.virtual("subtotal").get(function () {
  return this.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
});
cartSchema.set("toJSON", { virtuals: true });

export const Cart = mongoose.model("Cart", cartSchema);
