'use strict';

/**
 * config/rateLimit.js — Tiered Rate Limiting Configuration
 * ==========================================================
 * Route-specific and global rate limiters backed by Redis (with in-memory fallback):
 *
 *  Tier 1: authLimiter      → Login, Register, Forgot Password (5 req / 15 min per IP)
 *  Tier 2: mfaLimiter       → TOTP verification & setup (10 req / 15 min per IP)
 *  Tier 3: paymentLimiter   → Stripe PaymentIntents & refunds (15 req / min per IP)
 *  Tier 4: searchLimiter    → Public product search / catalog browse (120 prod / 300 dev req per min per IP)
 *  Tier 5: uploadLimiter    → File upload endpoints (20 req / hr per IP)
 *  Tier 6: adminLimiter     → Admin dashboard & mutation endpoints (200 prod / 500 dev req per min)
 *  Tier 7: generalLimiter   → Global catch-all /api (1000 prod / 5000 dev req per 15 min per IP)
 *
 * In production with multiple instances/containers, Redis keeps limits synchronized.
 * If Redis is down, it gracefully degrades to in-memory limiting without breaking requests.
 */

const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const logger = require('../utils/logger');

const isProduction = process.env.NODE_ENV === 'production';

// Lazy getter for redisClient to avoid circular dependencies
function getRedisClient() {
  try {
    const { redisClient } = require('./redis');
    return redisClient && redisClient.status === 'ready' ? redisClient : null;
  } catch {
    return null;
  }
}

/**
 * Factory to create a RedisStore with automatic prefix and ioredis sendCommand binding.
 * Falls back to undefined (in-memory) if Redis is not connected.
 */
function makeStore(prefix) {
  const client = getRedisClient();
  if (client) {
    try {
      return new RedisStore({
        sendCommand: (...args) => client.call(...args),
        prefix: `rl:${prefix}:`,
      });
    } catch (err) {
      logger.warn('Failed to initialize Redis rate-limit store, using memory fallback', {
        prefix,
        error: err.message,
      });
    }
  }
  return undefined; // In-memory fallback
}

// ── Shared Options ────────────────────────────────────────────────────────────

const sharedOptions = {
  standardHeaders: true, // Return standard RateLimit-* headers
  legacyHeaders: false,   // Disable X-RateLimit-* headers
  skip: () => process.env.NODE_ENV === 'test', // Skip in automated tests
  handler: (req, res, next, options) => {
    logger.warn('Rate limit exceeded', {
      ip: req.ip,
      method: req.method,
      path: req.originalUrl,
    });
    res.status(options.statusCode).json({
      success: false,
      message: options.message,
      retryAfter: Math.ceil(options.windowMs / 1000),
    });
  },
};

// ── Limiters ──────────────────────────────────────────────────────────────────

/**
 * Auth Limiter: 5 attempts per 15 minutes.
 * Prevents credential brute-forcing, credential stuffing, and password reset abuse.
 */
const authLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 5,
  message: 'Too many authentication attempts. Please try again after 15 minutes.',
  store: makeStore('auth'),
});

/**
 * MFA Limiter: 10 attempts per 15 minutes.
 * Prevents brute-forcing 6-digit TOTP codes or 16-character backup codes.
 */
const mfaLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 10,
  message: 'Too many MFA verification attempts. Please wait 15 minutes before trying again.',
  store: makeStore('mfa'),
});

/**
 * Payment Limiter: 15 requests per minute.
 * Protects Stripe PaymentIntent generation and card-testing abuse.
 */
const paymentLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 15,
  message: 'Payment request limit reached. Please wait a moment before trying again.',
  store: makeStore('payment'),
});

/**
 * Public Search & Catalog Limiter: 120 req/min in production (300 req/min in dev).
 * Protects database aggregation pipelines and text search from DDoS.
 */
const searchLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 1 * 60 * 1000, // 1 minute
  max: Number(process.env.SEARCH_RATE_LIMIT_MAX) || (isProduction ? 120 : 300),
  message: 'Too many search requests. Please slow down.',
  store: makeStore('search'),
});

/**
 * Upload Limiter: 20 uploads per hour.
 * Protects file storage bandwidth and Cloudinary/S3 limits.
 */
const uploadLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  message: 'Upload limit reached. You can upload at most 20 files per hour.',
  store: makeStore('upload'),
});

/**
 * Admin Limiter: 200 req/min in production (500 req/min in dev).
 * Generous for admin operations while preventing rogue script loops.
 */
const adminLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 1 * 60 * 1000, // 1 minute
  max: Number(process.env.ADMIN_RATE_LIMIT_MAX) || (isProduction ? 200 : 500),
  message: 'Admin request threshold exceeded. Please try again in a minute.',
  store: makeStore('admin'),
});

/**
 * General Limiter: 1000 req/15m in production (5000 req/15m in dev) across /api routes.
 */
const generalLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: Number(process.env.RATE_LIMIT_MAX) || (isProduction ? 1000 : 5000),
  message: 'Too many requests from this IP, please try again after 15 minutes.',
  store: makeStore('general'),
});

module.exports = {
  generalLimiter,
  authLimiter,
  mfaLimiter,
  paymentLimiter,
  searchLimiter,
  uploadLimiter,
  adminLimiter,
};
