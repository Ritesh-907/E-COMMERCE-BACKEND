'use strict';

/**
 * services/analytics.service.js — Admin Dashboard Analytics
 * ===========================================================
 * All functions run MongoDB aggregation pipelines.
 * Results are cached by analytics.job.js (hourly) and analytics.controller.js
 * (5-min TTL via cacheService.remember) — these functions are never called
 * on every dashboard page load.
 */

const mongoose = require('mongoose');
const Order    = require('../models/Order');
const User     = require('../models/User');
const Product  = require('../models/Product');
const Cart     = require('../models/Cart');
const Return   = require('../models/Return');
const logger   = require('../utils/logger');

// ── Date helpers ──────────────────────────────────────────────────────────────

function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function startOfWeek(date = new Date()) {
  const d = new Date(date);
  const day = d.getUTCDay(); // 0 = Sunday
  d.setUTCDate(d.getUTCDate() - day);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function startOfMonth(date = new Date()) {
  const d = new Date(date);
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

// ── getDashboardStats ─────────────────────────────────────────────────────────

/**
 * Returns overall KPI summary for the admin dashboard in one aggregation pass.
 *
 * @returns {Promise<{
 *   totalRevenue:    number,
 *   revenueToday:   number,
 *   revenueThisMonth: number,
 *   ordersByStatus: object,
 *   totalOrders:    number,
 *   ordersToday:    number,
 *   totalUsers:     number,
 *   newUsersToday:  number,
 *   lowStockCount:  number,
 *   topProduct:     object|null
 * }>}
 */
async function getDashboardStats() {
  const todayStart  = startOfDay();
  const monthStart  = startOfMonth();

  // ── Orders aggregation (single round-trip via $facet) ────────────────────
  const [orderStats] = await Order.aggregate([
    {
      $facet: {
        totalRevenue: [
          { $match: { isPaid: true, orderStatus: { $ne: 'cancelled' }, paymentStatus: { $ne: 'refunded' } } },
          { $group: { _id: null, total: { $sum: '$totalPrice' } } },
        ],
        revenueToday: [
          { $match: { isPaid: true, orderStatus: { $ne: 'cancelled' }, paymentStatus: { $ne: 'refunded' }, paidAt: { $gte: todayStart } } },
          { $group: { _id: null, total: { $sum: '$totalPrice' } } },
        ],
        revenueThisMonth: [
          { $match: { isPaid: true, orderStatus: { $ne: 'cancelled' }, paymentStatus: { $ne: 'refunded' }, paidAt: { $gte: monthStart } } },
          { $group: { _id: null, total: { $sum: '$totalPrice' } } },
        ],
        ordersByStatus: [
          { $group: { _id: '$orderStatus', count: { $sum: 1 } } },
        ],
        totalOrders: [
          { $count: 'count' },
        ],
        ordersToday: [
          { $match: { createdAt: { $gte: todayStart } } },
          { $count: 'count' },
        ],
        topProduct: [
          { $match: { isPaid: true, orderStatus: { $ne: 'cancelled' }, paymentStatus: { $ne: 'refunded' } } },
          { $unwind: '$items' },
          {
            $group: {
              _id:  '$items.product',
              name: { $first: '$items.name' },
              sold: { $sum:  '$items.quantity' },
            },
          },
          { $sort: { sold: -1 } },
          { $limit: 1 },
        ],
      },
    },
  ]);

  // ── User stats ────────────────────────────────────────────────────────────
  const [userStats] = await User.aggregate([
    {
      $facet: {
        total: [{ $count: 'count' }],
        today: [
          { $match: { createdAt: { $gte: todayStart } } },
          { $count: 'count' },
        ],
      },
    },
  ]);

  // ── Low stock count ───────────────────────────────────────────────────────
  const { LOW_STOCK_THRESHOLD } = require('../utils/constants');
  const lowStockCount = await Product.countDocuments({
    isPublished: true,
    stock:       { $lte: LOW_STOCK_THRESHOLD },
  });

  // ── Shape the status map ──────────────────────────────────────────────────
  const ordersByStatus = {};
  (orderStats.ordersByStatus || []).forEach(({ _id, count }) => {
    ordersByStatus[_id] = count;
  });

  return {
    totalRevenue:     orderStats.totalRevenue[0]?.total      || 0,
    revenueToday:     orderStats.revenueToday[0]?.total      || 0,
    revenueThisMonth: orderStats.revenueThisMonth[0]?.total  || 0,
    ordersByStatus,
    totalOrders:      orderStats.totalOrders[0]?.count       || 0,
    ordersToday:      orderStats.ordersToday[0]?.count       || 0,
    totalUsers:       userStats.total[0]?.count              || 0,
    newUsersToday:    userStats.today[0]?.count              || 0,
    lowStockCount,
    topProduct:       orderStats.topProduct[0]               || null,
  };
}

// ── getRevenueByPeriod ────────────────────────────────────────────────────────

/**
 * Revenue chart data grouped by day, week, or month.
 *
 * @param  {Date}   startDate
 * @param  {Date}   endDate
 * @param  {'daily'|'weekly'|'monthly'} period
 * @returns {Promise<Array<{ _id: string, revenue: number, orderCount: number }>>}
 */
async function getRevenueByPeriod(startDate, endDate, period = 'daily') {
  const dateFormats = {
    daily:   '%Y-%m-%d',
    weekly:  '%Y-W%U',   // Week number (00–53, Sunday start)
    monthly: '%Y-%m',
  };

  const dateFormat = dateFormats[period] || dateFormats.daily;

  const pipeline = [
    {
      $match: {
        isPaid: true,
        orderStatus: { $ne: 'cancelled' },
        paymentStatus: { $ne: 'refunded' },
        paidAt: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: { format: dateFormat, date: '$paidAt', timezone: 'UTC' },
        },
        revenue:    { $sum: '$totalPrice' },
        orderCount: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } }, // Chronological order
  ];

  return Order.aggregate(pipeline);
}

// ── getTopSellingProducts ─────────────────────────────────────────────────────

/**
 * Top N products by units sold across all paid orders.
 *
 * @param  {number} [limit=10]
 * @returns {Promise<Array<{
 *   productId: ObjectId,
 *   name:      string,
 *   sold:      number,
 *   revenue:   number,
 *   image:     string
 * }>>}
 */
async function getTopSellingProducts(limit = 10) {
  return Order.aggregate([
    { $match: { isPaid: true, orderStatus: { $ne: 'cancelled' }, paymentStatus: { $ne: 'refunded' } } },
    { $unwind: '$items' },
    {
      $group: {
        _id:     '$items.product',
        name:    { $first: '$items.name' },
        image:   { $first: '$items.image' },
        sold:    { $sum:   '$items.quantity' },
        revenue: { $sum:   { $multiply: ['$items.price', '$items.quantity'] } },
      },
    },
    { $sort: { sold: -1 } },
    { $limit: limit },
    {
      // Join to get current product details (slug for linking)
      $lookup: {
        from:         'products',
        localField:   '_id',
        foreignField: '_id',
        as:           'productDoc',
      },
    },
    {
      $project: {
        productId: '$_id',
        name:      1,
        image:     1,
        sold:      1,
        revenue:   { $round: ['$revenue', 2] },
        slug:      { $arrayElemAt: ['$productDoc.slug', 0] },
      },
    },
  ]);
}

// ── getUserStats ──────────────────────────────────────────────────────────────

/**
 * User registration and activity statistics.
 *
 * @returns {Promise<{
 *   total:           number,
 *   today:           number,
 *   thisWeek:        number,
 *   thisMonth:       number,
 *   activeLastMonth: number,
 *   byRole:          object
 * }>}
 */
async function getUserStats() {
  const todayStart = startOfDay();
  const weekStart  = startOfWeek();
  const monthStart = startOfMonth();
  const activeFrom = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [stats] = await User.aggregate([
    {
      $facet: {
        total: [{ $count: 'count' }],
        today: [
          { $match: { createdAt: { $gte: todayStart } } },
          { $count: 'count' },
        ],
        thisWeek: [
          { $match: { createdAt: { $gte: weekStart } } },
          { $count: 'count' },
        ],
        thisMonth: [
          { $match: { createdAt: { $gte: monthStart } } },
          { $count: 'count' },
        ],
        activeLastMonth: [
          { $match: { lastLogin: { $gte: activeFrom } } },
          { $count: 'count' },
        ],
        byRole: [
          { $group: { _id: '$role', count: { $sum: 1 } } },
        ],
      },
    },
  ]);

  const byRole = {};
  (stats.byRole || []).forEach(({ _id, count }) => {
    byRole[_id] = count;
  });

  return {
    total:           stats.total[0]?.count           || 0,
    today:           stats.today[0]?.count           || 0,
    thisWeek:        stats.thisWeek[0]?.count        || 0,
    thisMonth:       stats.thisMonth[0]?.count       || 0,
    activeLastMonth: stats.activeLastMonth[0]?.count || 0,
    byRole,
  };
}

// ── getConversionFunnel ───────────────────────────────────────────────────────

/**
 * Compute conversion funnel, AOV, repeat-buyer rate, and return rate.
 */
async function getConversionFunnel() {
  const [
    totalUsers,
    usersWithCarts,
    orderSummary,
    returnedOrders,
    repeatBuyersAgg,
  ] = await Promise.all([
    User.countDocuments({ isActive: true }),
    Cart.countDocuments({ 'items.0': { $exists: true } }),
    Order.aggregate([
      {
        $group: {
          _id:             null,
          totalOrders:     { $sum: 1 },
          paidOrders:      { $sum: { $cond: ['$isPaid', 1, 0] } },
          deliveredOrders: { $sum: { $cond: ['$isDelivered', 1, 0] } },
          paidRevenue:     { $sum: { $cond: ['$isPaid', '$totalPrice', 0] } },
        },
      },
    ]),
    Return.distinct('order', { status: { $ne: 'cancelled' } }),
    Order.aggregate([
      { $match: { orderStatus: { $ne: 'cancelled' } } },
      { $group: { _id: '$user', orderCount: { $sum: 1 } } },
      {
        $group: {
          _id:          null,
          totalBuyers:  { $sum: 1 },
          repeatBuyers: { $sum: { $cond: [{ $gte: ['$orderCount', 2] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const os = orderSummary[0] || {
    totalOrders:     0,
    paidOrders:      0,
    deliveredOrders: 0,
    paidRevenue:     0,
  };
  const rb = repeatBuyersAgg[0] || { totalBuyers: 0, repeatBuyers: 0 };

  const pct = (num, den) => (den > 0 ? Math.round((num / den) * 10000) / 100 : 0);
  const aov = os.paidOrders > 0 ? Math.round((os.paidRevenue / os.paidOrders) * 100) / 100 : 0;

  return {
    totalUsers,
    usersWithCarts,
    totalOrders:            os.totalOrders,
    paidOrders:             os.paidOrders,
    deliveredOrders:        os.deliveredOrders,
    returnedOrders:         returnedOrders.length,
    totalBuyers:            rb.totalBuyers,
    repeatBuyers:           rb.repeatBuyers,
    averageOrderValue:      aov,
    paidConversionRate:     pct(os.paidOrders, os.totalOrders),
    deliveryCompletionRate: pct(os.deliveredOrders, os.paidOrders),
    returnRate:             pct(returnedOrders.length, os.totalOrders),
    repeatBuyerRate:        pct(rb.repeatBuyers, rb.totalBuyers),
  };
}

// ── getCohortRetention ────────────────────────────────────────────────────────

/**
 * Group users by registration month (YYYY-MM) and summarize order activity.
 */
async function getCohortRetention() {
  const cohorts = await User.aggregate([
    {
      $lookup: {
        from:         'orders',
        localField:   '_id',
        foreignField: 'user',
        as:           'orders',
      },
    },
    {
      $project: {
        cohortMonth: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
        orderCount:  { $size: '$orders' },
        totalSpend:  {
          $sum: {
            $map: {
              input: '$orders',
              as:    'o',
              in:    { $cond: ['$$o.isPaid', '$$o.totalPrice', 0] },
            },
          },
        },
      },
    },
    {
      $group: {
        _id:          '$cohortMonth',
        users:        { $sum: 1 },
        buyers:       { $sum: { $cond: [{ $gte: ['$orderCount', 1] }, 1, 0] } },
        repeatBuyers: { $sum: { $cond: [{ $gte: ['$orderCount', 2] }, 1, 0] } },
        totalOrders:  { $sum: '$orderCount' },
        totalSpend:   { $sum: '$totalSpend' },
      },
    },
    { $sort: { _id: -1 } },
    { $limit: 12 },
  ]);

  return cohorts.map((c) => ({
    cohortMonth:  c._id,
    users:        c.users,
    buyers:       c.buyers,
    repeatBuyers: c.repeatBuyers,
    totalOrders:  c.totalOrders,
    totalSpend:   Math.round(c.totalSpend * 100) / 100,
  }));
}

// ─────────────────────────────────────────────────────────────────────────────

module.exports = {
  getDashboardStats,
  getRevenueByPeriod,
  getTopSellingProducts,
  getUserStats,
  getConversionFunnel,
  getCohortRetention,
};