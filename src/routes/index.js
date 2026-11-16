'use strict';

/**
 * routes/index.js — Central API Router
 * =======================================
 * Mounts all domain routers under /api/v1.
 * Imported and used in app.js:
 *   app.use('/api/v1', require('./routes/index'))
 *
 * Route map:
 *   GET  /api/v1/health          → liveness probe
 *   *    /api/v1/auth            → auth.routes.js
 *   *    /api/v1/mfa             → mfa.routes.js
 *   *    /api/v1/users           → user.routes.js
 *   *    /api/v1/products        → product.routes.js
 *   *    /api/v1/categories      → category.routes.js
 *   *    /api/v1/orders          → order.routes.js
 *   *    /api/v1/cart            → cart.routes.js
 *   *    /api/v1/reviews         → review.routes.js
 *   *    /api/v1/coupons         → coupon.routes.js
 *   *    /api/v1/payments        → payment.routes.js
 *   *    /api/v1/wishlist        → wishlist.routes.js
 *   *    /api/v1/analytics       → analytics.routes.js
 */

const express = require('express');

const authRouter      = require('./auth.routes');
const mfaRouter       = require('./mfa.routes');
const apiKeyRouter    = require('./apiKey.routes');
const userRouter      = require('./user.routes');
const productRouter   = require('./product.routes');
const categoryRouter  = require('./category.routes');
const orderRouter     = require('./order.routes');
const cartRouter      = require('./cart.routes');
const reviewRouter    = require('./review.routes');
const couponRouter    = require('./coupon.routes');
const paymentRouter   = require('./payment.routes');
const wishlistRouter  = require('./wishlist.routes');
const analyticsRouter = require('./analytics.routes');
const healthRouter    = require('./health.routes');
const returnRouter    = require('./return.routes');
const auditLogRouter  = require('./auditLog.routes');
const webhookRouter   = require('./webhook.routes');

const logger = require('../utils/logger');

const router = express.Router();

// ── Health & Metrics ──────────────────────────────────────────────────────────
// Liveness (/health, /health/live), Readiness (/health/ready, /health/deep), and Prometheus metrics
router.use('/health', healthRouter);

// ── Domain routers ────────────────────────────────────────────────────────────

router.use('/auth',      authRouter);
router.use('/mfa',       mfaRouter);
router.use('/api-keys',  apiKeyRouter);
router.use('/users',     userRouter);
router.use('/products',  productRouter);
router.use('/categories',categoryRouter);
router.use('/orders',    orderRouter);
router.use('/cart',      cartRouter);
router.use('/reviews',   reviewRouter);
router.use('/coupons',   couponRouter);
router.use('/payments',  paymentRouter);
router.use('/wishlist',  wishlistRouter);
router.use('/analytics', analyticsRouter);
router.use('/returns',   returnRouter);
router.use('/audit-logs', auditLogRouter);
router.use('/webhooks',   webhookRouter);

module.exports = router;