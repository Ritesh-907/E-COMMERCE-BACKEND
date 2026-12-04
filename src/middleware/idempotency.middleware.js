'use strict';

/**
 * middleware/idempotency.middleware.js — Request Idempotency Guard
 * ===================================================================
 * Prevents duplicate mutations (double orders, double charges) when clients
 * retry requests with the same `Idempotency-Key` header.
 *
 * Uses Redis when connected for sub-millisecond lookups, and falls back
 * seamlessly to MongoDB (`IdempotencyKey`) when Redis is unavailable.
 */

const crypto         = require('crypto');
const IdempotencyKey = require('../models/IdempotencyKey');
const AppError       = require('../utils/AppError');
const logger         = require('../utils/logger');

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const MAX_KEY_LENGTH          = 128;

const getRedisClient = () => {
  try {
    const { redisClient } = require('../config/redis');
    return redisClient && redisClient.status === 'ready' ? redisClient : null;
  } catch {
    return null;
  }
};

function hashRequestBody(body) {
  const serialized = JSON.stringify(body || {});
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

/**
 * Express middleware supporting optional `Idempotency-Key` header.
 * Pass `{ required: true }` to mandate the header.
 */
function idempotency({ required = false } = {}) {
  return async (req, res, next) => {
    const rawKey = req.headers['idempotency-key'];

    if (!rawKey) {
      if (required) {
        return next(new AppError('Idempotency-Key header is required.', 400));
      }
      return next();
    }

    const key = String(rawKey).trim();
    if (!key || key.length > MAX_KEY_LENGTH) {
      return next(
        new AppError(
          `Idempotency-Key must be between 1 and ${MAX_KEY_LENGTH} characters.`,
          400
        )
      );
    }

    if (!req.user?._id) {
      return next();
    }

    const userId      = req.user._id.toString();
    const method      = req.method.toUpperCase();
    const path        = req.baseUrl + req.path;
    const requestHash = hashRequestBody(req.body);
    const redis       = getRedisClient();
    const redisKey    = `idem:${userId}:${method}:${path}:${key}`;

    try {
      // ── Fast path: Redis ──────────────────────────────────────────────────
      if (redis) {
        const cachedRaw = await redis.get(redisKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached.status === 'processing') {
            return next(new AppError('Request with this Idempotency-Key is already in progress.', 409));
          }
          if (cached.requestHash !== requestHash) {
            return next(new AppError('Idempotency-Key cannot be reused with a different request payload.', 422));
          }
          res.setHeader('X-Idempotent-Replayed', 'true');
          return res.status(cached.statusCode).json(cached.responseBody);
        }

        const lockAcquired = await redis.set(
          redisKey,
          JSON.stringify({ status: 'processing', requestHash }),
          'EX',
          300,
          'NX'
        );
        if (!lockAcquired) {
          return next(new AppError('Request with this Idempotency-Key is already in progress.', 409));
        }
      } else {
        // ── Durable fallback: MongoDB ───────────────────────────────────────
        const existing = await IdempotencyKey.findOne({
          user: req.user._id,
          key,
          method,
          path,
        }).lean();

        if (existing) {
          if (existing.status === 'processing') {
            return next(new AppError('Request with this Idempotency-Key is already in progress.', 409));
          }
          if (existing.requestHash !== requestHash) {
            return next(new AppError('Idempotency-Key cannot be reused with a different request payload.', 422));
          }
          res.setHeader('X-Idempotent-Replayed', 'true');
          return res.status(existing.statusCode).json(existing.responseBody);
        }

        try {
          await IdempotencyKey.create({
            key,
            user:   req.user._id,
            method,
            path,
            requestHash,
            status: 'processing',
          });
        } catch (err) {
          if (err.code === 11000) {
            return next(new AppError('Request with this Idempotency-Key is already in progress.', 409));
          }
          throw err;
        }
      }

      // ── Capture outgoing JSON response ────────────────────────────────────
      const originalJson = res.json.bind(res);
      let persisted      = false;

      res.json = (body) => {
        if (persisted) {
          return originalJson(body);
        }
        persisted = true;
        const statusCode = res.statusCode || 200;

        const finishSave = async () => {
          try {
            if (statusCode < 500) {
              const record = {
                status:       'completed',
                requestHash,
                statusCode,
                responseBody: body,
              };

              if (redis) {
                await redis.set(
                  redisKey,
                  JSON.stringify(record),
                  'EX',
                  IDEMPOTENCY_TTL_SECONDS
                );
              } else {
                await IdempotencyKey.updateOne(
                  { user: req.user._id, key, method, path },
                  { $set: record }
                );
              }
            } else {
              // Release lock on 5xx so client can safely retry
              if (redis) {
                await redis.del(redisKey);
              } else {
                await IdempotencyKey.deleteOne({ user: req.user._id, key, method, path });
              }
            }
          } catch (e) {
            logger.warn('Idempotency persist failed', { error: e.message });
          }
        };

        finishSave().finally(() => originalJson(body));
        return res;
      };

      // Release lock if request fails before sending JSON (e.g. error middleware)
      res.on('close', () => {
        if (!persisted) {
          if (redis) {
            redis.del(redisKey).catch(() => {});
          } else {
            IdempotencyKey.deleteOne({
              user:   req.user._id,
              key,
              method,
              path,
              status: 'processing',
            }).catch(() => {});
          }
        }
      });

      return next();
    } catch (err) {
      logger.warn('Idempotency middleware error — proceeding without cache', {
        error: err.message,
      });
      return next();
    }
  };
}

module.exports = { idempotency };
