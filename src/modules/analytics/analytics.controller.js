import { Order } from "../order/order.model.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { ApiError } from "../../utils/ApiError.js";

export const getOverview = catchAsync(async (req, res) => {
  const now = new Date();
  const to = req.query.to ? new Date(req.query.to) : now;
  const from = req.query.from ? new Date(req.query.from) : new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to || to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000) throw ApiError.badRequest("Invalid analytics date range (maximum 366 days)");
  const baseMatch = { createdAt: { $gte: from, $lte: to } };
  const [totals, statusCounts, dailyRevenue, topProducts] = await Promise.all([
    Order.aggregate([
      { $match: { ...baseMatch, needsRefund: { $ne: true }, $or: [{ paymentStatus: "paid" }, { paymentMethod: "cod", status: "delivered" }] } },
      { $group: { _id: null, revenue: { $sum: "$total" }, revenueOrders: { $sum: 1 }, averageOrderValue: { $avg: "$total" } } },
    ]),
    Order.aggregate([
      { $match: baseMatch },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { ...baseMatch, needsRefund: { $ne: true }, $or: [{ paymentStatus: "paid" }, { paymentMethod: "cod", status: "delivered" }] } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Kolkata" } }, revenue: { $sum: "$total" }, orders: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: { ...baseMatch, needsRefund: { $ne: true }, $or: [{ paymentStatus: "paid" }, { paymentMethod: "cod", status: "delivered" }] } },
      { $unwind: "$items" },
      { $group: { _id: "$items.product", title: { $first: "$items.title" }, quantity: { $sum: "$items.quantity" }, revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } } } },
      { $sort: { quantity: -1 } }, { $limit: 5 },
    ]),
  ]);
  const statusMap = Object.fromEntries(statusCounts.map((item) => [item._id, item.count]));
  res.json({
    range: { from, to },
    revenue: totals[0]?.revenue || 0,
    revenueOrders: totals[0]?.revenueOrders || 0,
    averageOrderValue: Math.round((totals[0]?.averageOrderValue || 0) * 100) / 100,
    totalOrders: Object.values(statusMap).reduce((sum, value) => sum + value, 0),
    statusCounts: statusMap,
    dailyRevenue,
    topProducts,
  });
});
