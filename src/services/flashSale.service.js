'use strict';

/**
 * services/flashSale.service.js — Scheduled Flash Sales & Quota Enforcement
 * ============================================================================
 */

const FlashSale    = require('../models/FlashSale');
const Order        = require('../models/Order');
const cacheService = require('./cache.service');
const AppError     = require('../utils/AppError');
const { ORDER_STATUS } = require('../utils/enums');

const ACTIVE_FLASH_SALES_KEY = 'flash_sales:active';

async function getActiveFlashSales() {
  return cacheService.remember(ACTIVE_FLASH_SALES_KEY, 60, async () => {
    const now = new Date();
    return FlashSale.find({
      isActive: true,
      startsAt: { $lte: now },
      endsAt:   { $gt: now },
    })
      .populate('items.product', 'name slug price images stock isPublished')
      .sort({ endsAt: 1 })
      .lean();
  });
}

async function invalidateFlashSaleCache() {
  await cacheService.del(ACTIVE_FLASH_SALES_KEY).catch(() => {});
}

/**
 * Return a Map of productId -> active flash sale item info (with remaining quota).
 */
async function getActiveSalePriceMap(productIds = []) {
  const now        = new Date();
  const idStrSet   = new Set(productIds.map((id) => id.toString()));
  const activeSales = await FlashSale.find({
    isActive: true,
    startsAt: { $lte: now },
    endsAt:   { $gt: now },
  }).lean();

  const saleMap = new Map();

  for (const sale of activeSales) {
    for (const item of sale.items || []) {
      const pid = item.product.toString();
      if (idStrSet.size > 0 && !idStrSet.has(pid)) continue;
      const remaining =
        item.totalQuota !== null && item.totalQuota !== undefined
          ? item.totalQuota - (item.soldCount || 0)
          : Infinity;
      if (remaining <= 0) continue;

      const existing = saleMap.get(pid);
      if (!existing || item.salePrice < existing.salePrice) {
        saleMap.set(pid, {
          saleId:             sale._id,
          startsAt:           sale.startsAt,
          endsAt:             sale.endsAt,
          salePrice:          item.salePrice,
          maxQuantityPerUser: item.maxQuantityPerUser || 5,
          totalQuota:         item.totalQuota ?? null,
          soldCount:          item.soldCount || 0,
        });
      }
    }
  }

  return saleMap;
}

/**
 * Validate per-user purchase limits and atomically increment soldCount for
 * items bought during an active flash sale.
 */
async function applyAndConsumeFlashSales(orderItems, userId, session = null) {
  const productIds = orderItems.map((i) => i.product);
  const saleMap    = await getActiveSalePriceMap(productIds);
  if (saleMap.size === 0) return orderItems;

  for (const item of orderItems) {
    const pid      = item.product.toString();
    const saleInfo = saleMap.get(pid);
    if (!saleInfo) continue;

    // Only discount if salePrice is actually lower than item's base price
    const basePrice = item._basePrice !== undefined ? item._basePrice : item.price;
    if (saleInfo.salePrice >= basePrice) continue;

    // Enforce maxQuantityPerUser across orders placed during this flash sale window
    const priorOrders = await Order.find({
      user:        userId,
      orderStatus: { $ne: ORDER_STATUS.CANCELLED },
      createdAt:   { $gte: saleInfo.startsAt },
      'items.product': item.product,
    })
      .select('items')
      .lean();

    const priorQty = priorOrders.reduce((sum, ord) => {
      const matched = (ord.items || []).filter(
        (oi) => oi.product.toString() === pid
      );
      return sum + matched.reduce((s, m) => s + m.quantity, 0);
    }, 0);

    if (priorQty + item.quantity > saleInfo.maxQuantityPerUser) {
      throw new AppError(
        `Flash sale limit exceeded for "${item.name}". Maximum ${saleInfo.maxQuantityPerUser} per customer.`,
        400
      );
    }

    const elemMatch = { product: item.product };
    if (saleInfo.totalQuota !== null) {
      elemMatch.soldCount = { $lte: saleInfo.totalQuota - item.quantity };
    }

    const updateFilter = {
      _id:      saleInfo.saleId,
      isActive: true,
      items:    { $elemMatch: elemMatch },
    };

    const opts = { new: true };
    if (session) opts.session = session;

    const updatedSale = await FlashSale.findOneAndUpdate(
      updateFilter,
      { $inc: { 'items.$.soldCount': item.quantity } },
      opts
    );

    if (!updatedSale) {
      throw new AppError(
        `Flash sale quota exhausted for "${item.name}".`,
        400
      );
    }

    item.price    = saleInfo.salePrice;
    item.subtotal = Math.round(saleInfo.salePrice * item.quantity * 100) / 100;
  }

  await invalidateFlashSaleCache();
  return orderItems;
}

module.exports = {
  getActiveFlashSales,
  invalidateFlashSaleCache,
  getActiveSalePriceMap,
  applyAndConsumeFlashSales,
};
