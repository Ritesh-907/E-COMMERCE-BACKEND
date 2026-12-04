'use strict';

/**
 * services/discovery.service.js — Search, Facets, Autocomplete & Recommendations
 * =================================================================================
 */

const mongoose       = require('mongoose');
const Product        = require('../models/Product');
const Order          = require('../models/Order');
const RecentlyViewed = require('../models/RecentlyViewed');
const cacheService   = require('./cache.service');
const { ORDER_STATUS } = require('../utils/enums');

const MAX_RECENTLY_VIEWED = 20;

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Faceted product search using a single MongoDB $facet aggregation pass.
 */
async function facetedSearch(query = {}) {
  const page  = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip  = (page - 1) * limit;

  const baseMatch = { isPublished: true };

  if (query.search && query.search.trim()) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    baseMatch.$or = [
      { name: rx },
      { brand: rx },
      { description: rx },
      { tags: rx },
      { sku: rx },
    ];
  }

  // Facet-unfiltered base (before price/brand/rating/inStock filters so facet counts stay informative)
  const filterMatch = { ...baseMatch };

  if (query.category) {
    const ids = String(query.category)
      .split(',')
      .map((s) => s.trim())
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    if (ids.length === 1) filterMatch.category = ids[0];
    else if (ids.length > 1) filterMatch.category = { $in: ids };
  }

  if (query.brand) {
    const brands = String(query.brand)
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);
    if (brands.length > 0) {
      filterMatch.brand = {
        $in: brands.map((b) => new RegExp(`^${escapeRegex(b)}$`, 'i')),
      };
    }
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filterMatch.price = {};
    if (query.minPrice !== undefined && query.minPrice !== '') {
      filterMatch.price.$gte = Number(query.minPrice);
    }
    if (query.maxPrice !== undefined && query.maxPrice !== '') {
      filterMatch.price.$lte = Number(query.maxPrice);
    }
    if (Object.keys(filterMatch.price).length === 0) delete filterMatch.price;
  }

  if (query.minRating !== undefined && query.minRating !== '') {
    filterMatch['ratings.average'] = { $gte: Number(query.minRating) };
  }

  if (query.inStock === 'true' || query.inStock === true) {
    filterMatch.stock = { $gt: 0 };
  }

  if (query.tag && query.tag.trim()) {
    filterMatch.tags = query.tag.trim();
  }

  let sortStage = { createdAt: -1 };
  switch (query.sort) {
    case 'price_asc':
      sortStage = { price: 1, createdAt: -1 };
      break;
    case 'price_desc':
      sortStage = { price: -1, createdAt: -1 };
      break;
    case 'rating':
      sortStage = { 'ratings.average': -1, 'ratings.count': -1 };
      break;
    case 'bestselling':
      sortStage = { sold: -1, createdAt: -1 };
      break;
    case 'newest':
    default:
      sortStage = { createdAt: -1 };
      break;
  }

  const [agg] = await Product.aggregate([
    { $match: baseMatch },
    {
      $facet: {
        // Results after all active filters
        results: [
          { $match: filterMatch },
          { $sort: sortStage },
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from:         'categories',
              localField:   'category',
              foreignField: '_id',
              as:           'categoryDoc',
            },
          },
          {
            $addFields: {
              category: {
                $let: {
                  vars: { c: { $arrayElemAt: ['$categoryDoc', 0] } },
                  in: { _id: '$$c._id', name: '$$c.name', slug: '$$c.slug' },
                },
              },
            },
          },
          { $project: { categoryDoc: 0 } },
        ],
        totalCount: [
          { $match: filterMatch },
          { $count: 'count' },
        ],
        // Facets computed over baseMatch
        categories: [
          { $group: { _id: '$category', count: { $sum: 1 } } },
          {
            $lookup: {
              from:         'categories',
              localField:   '_id',
              foreignField: '_id',
              as:           'cat',
            },
          },
          { $unwind: { path: '$cat', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id:   1,
              count: 1,
              name:  '$cat.name',
              slug:  '$cat.slug',
            },
          },
          { $sort: { count: -1 } },
        ],
        brands: [
          { $match: { brand: { $exists: true, $ne: '' } } },
          { $group: { _id: '$brand', count: { $sum: 1 } } },
          { $project: { _id: 0, brand: '$_id', count: 1 } },
          { $sort: { count: -1 } },
          { $limit: 20 },
        ],
        priceRange: [
          {
            $group: {
              _id: null,
              min: { $min: '$price' },
              max: { $max: '$price' },
            },
          },
          { $project: { _id: 0, min: 1, max: 1 } },
        ],
        inStockCount: [
          { $match: { stock: { $gt: 0 } } },
          { $count: 'count' },
        ],
        ratingStats: [
          {
            $group: {
              _id:   null,
              r4:    { $sum: { $cond: [{ $gte: ['$ratings.average', 4] }, 1, 0] } },
              r3:    { $sum: { $cond: [{ $gte: ['$ratings.average', 3] }, 1, 0] } },
              r2:    { $sum: { $cond: [{ $gte: ['$ratings.average', 2] }, 1, 0] } },
              r1:    { $sum: { $cond: [{ $gte: ['$ratings.average', 1] }, 1, 0] } },
            },
          },
        ],
      },
    },
  ]);

  const total = agg.totalCount[0]?.count || 0;
  const rs    = agg.ratingStats[0] || { r4: 0, r3: 0, r2: 0, r1: 0 };

  return {
    products: agg.results,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    facets: {
      categories:   agg.categories,
      brands:       agg.brands,
      priceRange:   agg.priceRange[0] || { min: 0, max: 0 },
      inStockCount: agg.inStockCount[0]?.count || 0,
      ratings: {
        '4+': rs.r4,
        '3+': rs.r3,
        '2+': rs.r2,
        '1+': rs.r1,
      },
    },
  };
}

/**
 * Fast prefix/keyword autocomplete suggestions for product search bars.
 */
async function autocompleteProducts(q, limit = 8) {
  const clean = String(q || '').trim();
  if (!clean) return [];

  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 8));
  const cacheKey  = `autocomplete:${clean.toLowerCase()}:${safeLimit}`;

  return cacheService.remember(cacheKey, 120, async () => {
    const escaped = escapeRegex(clean);
    const prefix  = new RegExp(`^${escaped}`, 'i');
    const partial = new RegExp(escaped, 'i');

    const matches = await Product.find({
      isPublished: true,
      $or: [
        { name: prefix },
        { brand: prefix },
        { name: partial },
        { tags: partial },
        { sku: prefix },
      ],
    })
      .sort({ sold: -1, 'ratings.average': -1 })
      .limit(safeLimit)
      .select('name slug price brand images ratings stock')
      .lean();

    return matches;
  });
}

/**
 * Record a product view for an authenticated user (capped at 20 items).
 */
async function recordProductView(userId, productId) {
  if (!userId || !productId) return;

  const prodIdStr = productId.toString();
  let doc = await RecentlyViewed.findOne({ user: userId });

  if (!doc) {
    doc = await RecentlyViewed.create({
      user:  userId,
      items: [{ product: productId, viewedAt: new Date() }],
    });
    return doc;
  }

  const filtered = doc.items.filter((i) => i.product.toString() !== prodIdStr);
  doc.items = [
    { product: productId, viewedAt: new Date() },
    ...filtered,
  ].slice(0, MAX_RECENTLY_VIEWED);

  await doc.save();
  return doc;
}

/**
 * Fetch recently viewed published products for a user.
 */
async function getRecentlyViewed(userId, limit = 10) {
  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 10));
  const doc = await RecentlyViewed.findOne({ user: userId })
    .populate({
      path:   'items.product',
      select: 'name slug price comparePrice images ratings stock isPublished',
    })
    .lean();

  if (!doc || !doc.items) return [];

  return doc.items
    .filter((i) => i.product && i.product.isPublished)
    .slice(0, safeLimit)
    .map((i) => ({
      ...i.product,
      viewedAt: i.viewedAt,
    }));
}

/**
 * Co-purchase recommendations ("Frequently Bought Together") derived from
 * historical non-cancelled Orders, with same-category fallback.
 */
async function getFrequentlyBoughtTogether(productId, limit = 5) {
  const safeLimit = Math.min(12, Math.max(1, Number(limit) || 5));
  const prodObjId = new mongoose.Types.ObjectId(productId);

  const coPurchased = await Order.aggregate([
    {
      $match: {
        orderStatus:     { $ne: ORDER_STATUS.CANCELLED },
        'items.product': prodObjId,
      },
    },
    { $unwind: '$items' },
    { $match: { 'items.product': { $ne: prodObjId } } },
    {
      $group: {
        _id:           '$items.product',
        coOccurrences: { $sum: '$items.quantity' },
      },
    },
    { $sort: { coOccurrences: -1 } },
    { $limit: safeLimit * 2 },
  ]);

  let products = [];
  if (coPurchased.length > 0) {
    const ids = coPurchased.map((c) => c._id);
    const docs = await Product.find({
      _id:         { $in: ids },
      isPublished: true,
    })
      .select('name slug price comparePrice images ratings stock')
      .lean();

    const docMap = new Map(docs.map((d) => [d._id.toString(), d]));
    products = coPurchased
      .map((c) => {
        const p = docMap.get(c._id.toString());
        return p ? { ...p, coOccurrences: c.coOccurrences } : null;
      })
      .filter(Boolean)
      .slice(0, safeLimit);
  }

  // Fallback: top-selling published products in the same category
  if (products.length === 0) {
    const base = await Product.findById(productId).select('category').lean();
    if (base) {
      products = await Product.find({
        category:    base.category,
        _id:         { $ne: prodObjId },
        isPublished: true,
      })
        .sort({ sold: -1, 'ratings.average': -1 })
        .limit(safeLimit)
        .select('name slug price comparePrice images ratings stock')
        .lean();
    }
  }

  return products;
}

module.exports = {
  facetedSearch,
  autocompleteProducts,
  recordProductView,
  getRecentlyViewed,
  getFrequentlyBoughtTogether,
};
