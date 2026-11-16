'use strict';

/**
 * controllers/webhook.controller.js — Outbound Webhooks Management
 * ================================================================
 * Controller for registering, listing, testing, and managing outbound
 * webhook endpoints with HMAC-SHA256 signature verification.
 */

const WebhookSubscription = require('../models/WebhookSubscription');
const webhookService      = require('../services/webhook.service');
const asyncHandler        = require('../utils/asyncHandler');
const AppError            = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
  noContentResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');

// ── createSubscription ────────────────────────────────────────────────────────

/**
 * POST /api/v1/webhooks
 * Register a new outbound webhook endpoint. Generates a unique HMAC secret.
 */
exports.createSubscription = asyncHandler(async (req, res) => {
  const { url, events, description } = req.body;

  if (!url) {
    throw new AppError('Webhook URL is required', 400);
  }

  const secret = webhookService.generateSecret();

  const subscription = await WebhookSubscription.create({
    user:        req.user._id,
    url,
    secret,
    events:      Array.isArray(events) && events.length > 0 ? events : ['*'],
    description: description || '',
  });

  return createdResponse(res, subscription, 'Webhook subscription created successfully');
});

// ── getMySubscriptions ────────────────────────────────────────────────────────

/**
 * GET /api/v1/webhooks
 * List all webhook subscriptions owned by the authenticated user.
 */
exports.getMySubscriptions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = { user: req.user._id };
  // Admin can optionally query all subscriptions
  if (['admin', 'super-admin'].includes(req.user.role) && req.query.all === 'true') {
    delete filter.user;
  }

  const [subscriptions, total] = await Promise.all([
    WebhookSubscription.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    WebhookSubscription.countDocuments(filter),
  ]);

  return paginatedResponse(
    res,
    subscriptions,
    buildPaginationMeta(total, page, limit),
    'Webhook subscriptions retrieved'
  );
});

// ── getSubscriptionById ───────────────────────────────────────────────────────

/**
 * GET /api/v1/webhooks/:id
 */
exports.getSubscriptionById = asyncHandler(async (req, res) => {
  const subscription = await WebhookSubscription.findById(req.params.id);

  if (!subscription) {
    throw new AppError('Webhook subscription not found', 404);
  }

  // Authorize owner or admin
  if (
    subscription.user.toString() !== req.user._id.toString() &&
    !['admin', 'super-admin'].includes(req.user.role)
  ) {
    throw new AppError('Not authorized to access this webhook subscription', 403);
  }

  return successResponse(res, subscription, 'Webhook subscription retrieved');
});

// ── updateSubscription ────────────────────────────────────────────────────────

/**
 * PATCH /api/v1/webhooks/:id
 */
exports.updateSubscription = asyncHandler(async (req, res) => {
  const subscription = await WebhookSubscription.findById(req.params.id);

  if (!subscription) {
    throw new AppError('Webhook subscription not found', 404);
  }

  if (
    subscription.user.toString() !== req.user._id.toString() &&
    !['admin', 'super-admin'].includes(req.user.role)
  ) {
    throw new AppError('Not authorized to update this webhook subscription', 403);
  }

  const { url, events, description, isActive } = req.body;

  if (url !== undefined) subscription.url = url;
  if (events !== undefined && Array.isArray(events)) subscription.events = events;
  if (description !== undefined) subscription.description = description;

  if (isActive !== undefined) {
    subscription.isActive = Boolean(isActive);
    if (subscription.isActive) {
      // Re-enabling resets failure count
      subscription.failureCount = 0;
    }
  }

  await subscription.save();

  return successResponse(res, subscription, 'Webhook subscription updated successfully');
});

// ── deleteSubscription ────────────────────────────────────────────────────────

/**
 * DELETE /api/v1/webhooks/:id
 */
exports.deleteSubscription = asyncHandler(async (req, res) => {
  const subscription = await WebhookSubscription.findById(req.params.id);

  if (!subscription) {
    throw new AppError('Webhook subscription not found', 404);
  }

  if (
    subscription.user.toString() !== req.user._id.toString() &&
    !['admin', 'super-admin'].includes(req.user.role)
  ) {
    throw new AppError('Not authorized to delete this webhook subscription', 403);
  }

  await subscription.deleteOne();

  return noContentResponse(res);
});

// ── testSubscription ──────────────────────────────────────────────────────────

/**
 * POST /api/v1/webhooks/:id/test
 * Dispatches a simulated 'ping' event to test connectivity and signature.
 */
exports.testSubscription = asyncHandler(async (req, res) => {
  const subscription = await WebhookSubscription.findById(req.params.id);

  if (!subscription) {
    throw new AppError('Webhook subscription not found', 404);
  }

  if (
    subscription.user.toString() !== req.user._id.toString() &&
    !['admin', 'super-admin'].includes(req.user.role)
  ) {
    throw new AppError('Not authorized to test this webhook subscription', 403);
  }

  const result = await webhookService.deliverPayload({
    subscriptionId: subscription._id.toString(),
    event: 'ping',
    payload: {
      message: 'Webhook test ping verification from ecommerce backend',
      timestamp: new Date().toISOString(),
    },
  });

  return successResponse(res, result, 'Test webhook dispatched successfully');
});
