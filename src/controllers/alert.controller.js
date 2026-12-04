'use strict';

/**
 * controllers/alert.controller.js — Back-in-Stock & Price-Drop Alerts
 * ======================================================================
 */

const mongoose     = require('mongoose');
const Product      = require('../models/Product');
const ProductAlert = require('../models/ProductAlert');
const asyncHandler = require('../utils/asyncHandler');
const AppError     = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');
const { PRODUCT_ALERT_TYPE } = require('../utils/enums');

/**
 * GET /api/v1/alerts
 * List the authenticated user's product alert subscriptions.
 */
exports.getMyAlerts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = { user: req.user._id };
  if (req.query.alertType) {
    filter.alertType = req.query.alertType;
  }
  if (req.query.isActive !== undefined) {
    filter.isActive = req.query.isActive === 'true' || req.query.isActive === true;
  } else {
    filter.isActive = true;
  }

  const [alerts, total] = await Promise.all([
    ProductAlert.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('product', 'name slug price comparePrice stock images isPublished variants')
      .lean(),
    ProductAlert.countDocuments(filter),
  ]);

  paginatedResponse(res, alerts, buildPaginationMeta(total, page, limit));
});

/**
 * POST /api/v1/alerts
 * Subscribe (or reactivate) a back-in-stock or price-drop alert.
 */
exports.subscribeAlert = asyncHandler(async (req, res) => {
  const { productId, variantId = null, alertType, targetPrice = null } = req.body;

  const product = await Product.findById(productId);
  if (!product || !product.isPublished) {
    throw new AppError('Product not found or unavailable.', 404);
  }

  let currentStock = product.stock;
  let currentPrice = product.price;

  if (variantId) {
    const variant = product.variants?.id(variantId);
    if (!variant) {
      throw new AppError('Product variant not found.', 404);
    }
    currentStock = variant.stock;
    currentPrice = variant.price;
  }

  if (alertType === PRODUCT_ALERT_TYPE.BACK_IN_STOCK && currentStock > 0) {
    throw new AppError('This item is currently in stock.', 400);
  }

  if (
    alertType === PRODUCT_ALERT_TYPE.PRICE_DROP &&
    targetPrice !== null &&
    targetPrice >= currentPrice
  ) {
    throw new AppError(
      `Target price ($${Number(targetPrice).toFixed(2)}) must be lower than the current price ($${Number(currentPrice).toFixed(2)}).`,
      400
    );
  }

  const alert = await ProductAlert.findOneAndUpdate(
    {
      user:      req.user._id,
      product:   productId,
      variantId: variantId || null,
      alertType,
    },
    {
      $set: {
        targetPrice:      alertType === PRODUCT_ALERT_TYPE.PRICE_DROP ? targetPrice : null,
        priceAtSubscribe: currentPrice,
        isActive:         true,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  createdResponse(res, { alert }, 'Product alert subscription saved.');
});

/**
 * DELETE /api/v1/alerts/:id
 * Unsubscribe from a product alert.
 */
exports.deleteAlert = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid alert ID.', 400);
  }

  const alert = await ProductAlert.findOneAndDelete({
    _id:  req.params.id,
    user: req.user._id,
  });

  if (!alert) {
    throw new AppError('Alert subscription not found.', 404);
  }

  successResponse(res, null, 'Product alert removed.');
});
