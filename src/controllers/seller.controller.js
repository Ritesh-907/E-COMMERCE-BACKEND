'use strict';

/**
 * controllers/seller.controller.js — Multi-Vendor Marketplace Controller
 * =========================================================================
 */

const mongoose           = require('mongoose');
const SellerProfile      = require('../models/SellerProfile');
const SubOrder           = require('../models/SubOrder');
const SellerPayout       = require('../models/SellerPayout');
const Product            = require('../models/Product');
const User               = require('../models/User');
const marketplaceService = require('../services/marketplace.service');
const notificationService = require('../services/notification.service');
const cacheService       = require('../services/cache.service');
const asyncHandler       = require('../utils/asyncHandler');
const AppError           = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');
const {
  USER_ROLES,
  SELLER_VERIFICATION_STATUS,
  NOTIFICATION_TYPE,
} = require('../utils/enums');

// ── Public Storefronts ────────────────────────────────────────────────────────

/**
 * GET /api/v1/sellers
 * List approved seller storefronts.
 */
exports.listStorefronts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = { verificationStatus: SELLER_VERIFICATION_STATUS.APPROVED };
  if (req.query.search) {
    filter.storeName = { $regex: req.query.search.trim(), $options: 'i' };
  }

  const [storefronts, total] = await Promise.all([
    SellerProfile.find(filter)
      .sort({ 'ratings.average': -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('storeName slug description logo banner ratings createdAt')
      .lean(),
    SellerProfile.countDocuments(filter),
  ]);

  paginatedResponse(res, storefronts, buildPaginationMeta(total, page, limit));
});

/**
 * GET /api/v1/sellers/:idOrSlug
 * Get a single approved storefront profile + its published products.
 */
exports.getStorefront = asyncHandler(async (req, res) => {
  const { idOrSlug } = req.params;
  const query = mongoose.isValidObjectId(idOrSlug)
    ? { _id: idOrSlug }
    : { slug: idOrSlug.toLowerCase() };

  const profile = await SellerProfile.findOne({
    ...query,
    verificationStatus: SELLER_VERIFICATION_STATUS.APPROVED,
  })
    .select('-payoutBalance -totalEarnings -totalPaidOut -stripeAccountId')
    .populate('user', 'name avatar');

  if (!profile) {
    throw new AppError('Seller storefront not found.', 404);
  }

  const products = await Product.find({
    seller:      profile.user._id,
    isPublished: true,
  })
    .sort({ sold: -1, createdAt: -1 })
    .limit(20)
    .select('name slug price comparePrice images ratings stock')
    .lean();

  successResponse(res, { storefront: profile, products });
});

// ── Seller Onboarding & Profile ───────────────────────────────────────────────

/**
 * POST /api/v1/sellers/apply
 * Submit a seller onboarding application (creates a pending SellerProfile).
 */
exports.applyAsSeller = asyncHandler(async (req, res) => {
  const existing = await SellerProfile.findOne({ user: req.user._id });
  if (existing) {
    throw new AppError(
      `You already have a seller profile (status: ${existing.verificationStatus}).`,
      409
    );
  }

  const profile = await SellerProfile.create({
    user:               req.user._id,
    storeName:          req.body.storeName,
    description:        req.body.description || '',
    supportEmail:       req.body.supportEmail || req.user.email,
    supportPhone:       req.body.supportPhone || req.user.phone || '',
    businessAddress:    req.body.businessAddress || {},
    stripeAccountId:    req.body.stripeAccountId || null,
    verificationStatus: SELLER_VERIFICATION_STATUS.PENDING,
  });

  createdResponse(
    res,
    { profile },
    'Seller application submitted and pending review.'
  );
});

/**
 * GET /api/v1/sellers/me/profile
 */
exports.getMySellerProfile = asyncHandler(async (req, res) => {
  const profile = await SellerProfile.findOne({ user: req.user._id });
  if (!profile) {
    throw new AppError('Seller profile not found. Apply first via /sellers/apply.', 404);
  }
  successResponse(res, { profile });
});

/**
 * PATCH /api/v1/sellers/me/profile
 */
exports.updateMySellerProfile = asyncHandler(async (req, res) => {
  const profile = await SellerProfile.findOne({ user: req.user._id });
  if (!profile) {
    throw new AppError('Seller profile not found.', 404);
  }

  const editable = [
    'storeName',
    'description',
    'supportEmail',
    'supportPhone',
    'businessAddress',
    'stripeAccountId',
  ];
  for (const field of editable) {
    if (req.body[field] !== undefined) {
      profile[field] = req.body[field];
    }
  }

  await profile.save();
  successResponse(res, { profile }, 'Seller profile updated.');
});

// ── Seller Sub-Order Fulfillment ──────────────────────────────────────────────

/**
 * GET /api/v1/sellers/me/orders
 */
exports.getMySubOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = { seller: req.user._id };
  if (req.query.status) {
    filter.fulfillmentStatus = req.query.status;
  }

  const [subOrders, total] = await Promise.all([
    SubOrder.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('parentOrder', 'orderNumber paymentMethod paymentStatus isPaid')
      .populate('buyer', 'name email')
      .lean(),
    SubOrder.countDocuments(filter),
  ]);

  paginatedResponse(res, subOrders, buildPaginationMeta(total, page, limit));
});

/**
 * GET /api/v1/sellers/me/orders/:subOrderId
 */
exports.getMySubOrderById = asyncHandler(async (req, res) => {
  const { subOrderId } = req.params;
  if (!mongoose.isValidObjectId(subOrderId)) {
    throw new AppError('Invalid sub-order ID.', 400);
  }

  const subOrder = await SubOrder.findById(subOrderId)
    .populate('parentOrder', 'orderNumber paymentMethod paymentStatus isPaid orderStatus')
    .populate('buyer', 'name email');

  if (!subOrder) {
    throw new AppError('Sub-order not found.', 404);
  }

  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
  if (!isAdmin && subOrder.seller.toString() !== req.user._id.toString()) {
    throw new AppError('You are not authorized to view this sub-order.', 403);
  }

  successResponse(res, { subOrder });
});

/**
 * PATCH /api/v1/sellers/me/orders/:subOrderId/status
 */
exports.updateMySubOrderStatus = asyncHandler(async (req, res) => {
  const { subOrderId } = req.params;
  if (!mongoose.isValidObjectId(subOrderId)) {
    throw new AppError('Invalid sub-order ID.', 400);
  }

  const subOrder = await marketplaceService.updateSubOrderStatus(
    subOrderId,
    req.user,
    req.body
  );

  successResponse(res, { subOrder }, 'Sub-order updated.');
});

// ── Seller Payouts & Analytics ────────────────────────────────────────────────

/**
 * GET /api/v1/sellers/me/payouts
 */
exports.getMyPayouts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const [profile, payouts, total] = await Promise.all([
    SellerProfile.findOne({ user: req.user._id })
      .select('payoutBalance totalEarnings totalPaidOut stripeAccountId')
      .lean(),
    SellerPayout.find({ seller: req.user._id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    SellerPayout.countDocuments({ seller: req.user._id }),
  ]);

  if (!profile) {
    throw new AppError('Seller profile not found.', 404);
  }

  paginatedResponse(res, payouts, {
    ...buildPaginationMeta(total, page, limit),
    balance: profile,
  });
});

/**
 * POST /api/v1/sellers/me/payouts
 */
exports.requestPayout = asyncHandler(async (req, res) => {
  const result = await marketplaceService.requestSellerPayout(
    req.user._id,
    req.body
  );
  createdResponse(res, result, 'Payout request submitted.');
});

/**
 * GET /api/v1/sellers/me/analytics
 */
exports.getMyAnalytics = asyncHandler(async (req, res) => {
  const analytics = await marketplaceService.getSellerAnalytics(req.user._id);
  if (!analytics.profile) {
    throw new AppError('Seller profile not found.', 404);
  }
  successResponse(res, { analytics });
});

// ── Admin Marketplace Management ──────────────────────────────────────────────

/**
 * GET /api/v1/sellers/admin/all
 */
exports.adminListSellers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = {};
  if (req.query.status) {
    filter.verificationStatus = req.query.status;
  }

  const [sellers, total] = await Promise.all([
    SellerProfile.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('user', 'name email role isActive')
      .lean(),
    SellerProfile.countDocuments(filter),
  ]);

  paginatedResponse(res, sellers, buildPaginationMeta(total, page, limit));
});

/**
 * PATCH /api/v1/sellers/admin/:id/verify
 */
exports.adminVerifySeller = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError('Invalid seller profile ID.', 400);
  }

  const profile = await SellerProfile.findById(id);
  if (!profile) {
    throw new AppError('Seller profile not found.', 404);
  }

  const { status, rejectionReason = '', commissionRate } = req.body;
  profile.verificationStatus = status;
  profile.rejectionReason    = status === SELLER_VERIFICATION_STATUS.APPROVED ? '' : rejectionReason;

  if (commissionRate !== undefined) {
    profile.commissionRate = commissionRate;
  }

  if (status === SELLER_VERIFICATION_STATUS.APPROVED) {
    profile.verifiedAt = new Date();
    profile.verifiedBy = req.user._id;

    // Promote standard user to seller role (never downgrade admins)
    const userDoc = await User.findById(profile.user);
    if (userDoc && userDoc.role === USER_ROLES.USER) {
      userDoc.role = USER_ROLES.SELLER;
      await userDoc.save({ validateBeforeSave: false });
      cacheService.del(`user:${userDoc._id}`).catch(() => {});
    }
  }

  await profile.save();

  notificationService
    .createNotification({
      userId:   profile.user,
      type:     NOTIFICATION_TYPE.SYSTEM,
      title:    `Seller Application ${status.toUpperCase()}`,
      message:
        status === SELLER_VERIFICATION_STATUS.APPROVED
          ? `Congratulations! Your storefront "${profile.storeName}" has been approved.`
          : `Your storefront "${profile.storeName}" status changed to "${status}". ${rejectionReason}`.trim(),
      link:     '/seller/dashboard',
      metadata: { sellerProfileId: profile._id, status },
    })
    .catch(() => {});

  successResponse(res, { profile }, `Seller profile marked as ${status}.`);
});

/**
 * GET /api/v1/sellers/admin/payouts
 */
exports.adminListPayouts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = {};
  if (req.query.status) {
    filter.status = req.query.status;
  }

  const [payouts, total] = await Promise.all([
    SellerPayout.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('seller', 'name email')
      .populate('sellerProfile', 'storeName slug stripeAccountId')
      .lean(),
    SellerPayout.countDocuments(filter),
  ]);

  paginatedResponse(res, payouts, buildPaginationMeta(total, page, limit));
});

/**
 * PATCH /api/v1/sellers/admin/payouts/:payoutId
 */
exports.adminProcessPayout = asyncHandler(async (req, res) => {
  const { payoutId } = req.params;
  if (!mongoose.isValidObjectId(payoutId)) {
    throw new AppError('Invalid payout ID.', 400);
  }

  const payout = await marketplaceService.processSellerPayout(
    payoutId,
    req.user._id,
    req.body
  );

  successResponse(res, { payout }, `Payout ${payout.status}.`);
});
