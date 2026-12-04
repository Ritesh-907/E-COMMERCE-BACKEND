'use strict';

/**
 * controllers/subscription.controller.js — Auto-Reorder Subscription Handlers
 * ============================================================================
 */

const mongoose            = require('mongoose');
const Subscription        = require('../models/Subscription');
const orderService        = require('../services/order.service');
const subscriptionService = require('../services/subscription.service');
const asyncHandler        = require('../utils/asyncHandler');
const AppError            = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');
const { SUBSCRIPTION_STATUS } = require('../utils/enums');

exports.getMySubscriptions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = { user: req.user._id };
  if (req.query.status) filter.status = req.query.status;

  const [subscriptions, total] = await Promise.all([
    Subscription.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('items.product', 'name slug price images stock')
      .lean(),
    Subscription.countDocuments(filter),
  ]);

  paginatedResponse(res, subscriptions, buildPaginationMeta(total, page, limit));
});

exports.createSubscription = asyncHandler(async (req, res) => {
  const { items, shippingAddress, shippingMethod, paymentMethod, interval } = req.body;

  const stockCheck = await orderService.validateStock(items);
  if (!stockCheck.valid) {
    throw new AppError(
      `Items unavailable: ${stockCheck.outOfStock.map((i) => i.name).join(', ')}`,
      400
    );
  }

  const intervalDays = subscriptionService.getIntervalDays(interval);
  const nextRunAt    = new Date(Date.now() + intervalDays * 86400_000);

  const subscription = await Subscription.create({
    user: req.user._id,
    items,
    shippingAddress,
    shippingMethod,
    paymentMethod,
    interval,
    intervalDays,
    status: SUBSCRIPTION_STATUS.ACTIVE,
    nextRunAt,
  });

  createdResponse(res, { subscription }, 'Auto-reorder subscription created.');
});

exports.updateSubscription = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid subscription ID.', 400);
  }

  const subscription = await Subscription.findOne({
    _id:  req.params.id,
    user: req.user._id,
  });

  if (!subscription) {
    throw new AppError('Subscription not found.', 404);
  }

  if (subscription.status === SUBSCRIPTION_STATUS.CANCELLED) {
    throw new AppError('Cancelled subscriptions cannot be modified.', 400);
  }

  if (req.body.interval) {
    subscription.interval     = req.body.interval;
    subscription.intervalDays = subscriptionService.getIntervalDays(req.body.interval);
  }
  if (req.body.status) {
    subscription.status = req.body.status;
    if (req.body.status === SUBSCRIPTION_STATUS.ACTIVE) {
      subscription.failureCount = 0;
      subscription.lastError    = null;
    }
  }
  if (req.body.shippingMethod)  subscription.shippingMethod  = req.body.shippingMethod;
  if (req.body.paymentMethod)   subscription.paymentMethod   = req.body.paymentMethod;
  if (req.body.shippingAddress) subscription.shippingAddress = req.body.shippingAddress;

  await subscription.save();
  successResponse(res, { subscription }, 'Subscription updated.');
});

exports.runSubscriptionNow = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid subscription ID.', 400);
  }

  const subscription = await Subscription.findOne({
    _id:  req.params.id,
    user: req.user._id,
  });

  if (!subscription) {
    throw new AppError('Subscription not found.', 404);
  }

  const order = await subscriptionService.executeSubscriptionRenewal(subscription);
  createdResponse(res, { order, subscription }, 'Subscription renewal order placed.');
});

exports.cancelSubscription = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid subscription ID.', 400);
  }

  const subscription = await Subscription.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { status: SUBSCRIPTION_STATUS.CANCELLED } },
    { new: true }
  );

  if (!subscription) {
    throw new AppError('Subscription not found.', 404);
  }

  successResponse(res, { subscription }, 'Subscription cancelled.');
});
