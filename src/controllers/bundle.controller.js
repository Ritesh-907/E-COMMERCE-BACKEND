'use strict';

/**
 * controllers/bundle.controller.js — Product Bundles Handlers
 * ==============================================================
 */

const mongoose      = require('mongoose');
const ProductBundle = require('../models/ProductBundle');
const Product       = require('../models/Product');
const Cart          = require('../models/Cart');
const asyncHandler  = require('../utils/asyncHandler');
const AppError      = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');

function enrichBundle(bundle) {
  const regularTotal = Math.round(
    (bundle.items || []).reduce((sum, i) => {
      const price = i.product?.price || 0;
      return sum + price * (i.quantity || 1);
    }, 0) * 100
  ) / 100;

  const savingsAmount  = Math.round(Math.max(0, regularTotal - bundle.bundlePrice) * 100) / 100;
  const savingsPercent = regularTotal > 0 ? Math.round((savingsAmount / regularTotal) * 100) : 0;

  return {
    ...bundle,
    regularTotal,
    savingsAmount,
    savingsPercent,
  };
}

exports.listBundles = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const filter = { isPublished: true };

  const [bundles, total] = await Promise.all([
    ProductBundle.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('items.product', 'name slug price images stock isPublished')
      .lean(),
    ProductBundle.countDocuments(filter),
  ]);

  paginatedResponse(
    res,
    bundles.map(enrichBundle),
    buildPaginationMeta(total, page, limit)
  );
});

exports.getBundle = asyncHandler(async (req, res) => {
  const { idOrSlug } = req.params;
  const query = mongoose.isValidObjectId(idOrSlug)
    ? { _id: idOrSlug, isPublished: true }
    : { slug: idOrSlug.toLowerCase(), isPublished: true };

  const bundle = await ProductBundle.findOne(query)
    .populate('items.product', 'name slug price images stock isPublished')
    .lean();

  if (!bundle) throw new AppError('Product bundle not found.', 404);
  successResponse(res, { bundle: enrichBundle(bundle) });
});

exports.createBundle = asyncHandler(async (req, res) => {
  const prodIds = req.body.items.map((i) => i.product);
  const found   = await Product.countDocuments({ _id: { $in: prodIds } });
  if (found < prodIds.length) {
    throw new AppError('One or more products in the bundle do not exist.', 400);
  }

  const bundle = await ProductBundle.create({
    ...req.body,
    seller: req.user._id,
  });

  const populated = await ProductBundle.findById(bundle._id)
    .populate('items.product', 'name slug price images stock isPublished')
    .lean();

  createdResponse(res, { bundle: enrichBundle(populated) }, 'Product bundle created.');
});

exports.updateBundle = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid bundle ID.', 400);
  }

  const bundle = await ProductBundle.findById(req.params.id);
  if (!bundle) throw new AppError('Product bundle not found.', 404);

  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
  if (!isAdmin && bundle.seller?.toString() !== req.user._id.toString()) {
    throw new AppError('Not authorized to modify this bundle.', 403);
  }

  Object.assign(bundle, req.body);
  await bundle.save();

  const populated = await ProductBundle.findById(bundle._id)
    .populate('items.product', 'name slug price images stock isPublished')
    .lean();

  successResponse(res, { bundle: enrichBundle(populated) }, 'Product bundle updated.');
});

exports.deleteBundle = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid bundle ID.', 400);
  }

  const bundle = await ProductBundle.findById(req.params.id);
  if (!bundle) throw new AppError('Product bundle not found.', 404);

  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
  if (!isAdmin && bundle.seller?.toString() !== req.user._id.toString()) {
    throw new AppError('Not authorized to delete this bundle.', 403);
  }

  await bundle.deleteOne();
  successResponse(res, null, 'Product bundle deleted.');
});

exports.addBundleToCart = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid bundle ID.', 400);
  }

  const bundle = await ProductBundle.findOne({
    _id:         req.params.id,
    isPublished: true,
  }).populate('items.product');

  if (!bundle) throw new AppError('Product bundle not found.', 404);

  for (const item of bundle.items) {
    if (!item.product || !item.product.isPublished || item.product.stock < item.quantity) {
      throw new AppError(
        `Bundle item "${item.product?.name || 'Unknown'}" has insufficient stock.`,
        400
      );
    }
  }

  let cart = await Cart.findOne({ user: req.user._id });
  if (!cart) cart = new Cart({ user: req.user._id, items: [] });

  for (const item of bundle.items) {
    const existing = cart.items.find(
      (ci) => ci.product.toString() === item.product._id.toString()
    );
    if (existing) {
      existing.quantity = Math.min(existing.quantity + item.quantity, item.product.stock);
    } else {
      cart.items.push({
        product:  item.product._id,
        quantity: item.quantity,
        price:    item.product.price,
      });
    }
  }

  await cart.save();
  successResponse(res, { cart }, 'Bundle items added to cart.');
});
