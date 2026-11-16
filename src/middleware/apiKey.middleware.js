'use strict';

/**
 * middleware/apiKey.middleware.js — API Key Authentication & Scope Check
 * ========================================================================
 * Verifies machine-to-machine requests authenticated via `x-api-key` header
 * or `Authorization: ApiKey <rawKey>`.
 *
 * Attaches:
 *   req.apiKey = apiKeyDocument
 *   req.user   = associated user document
 *   req.isApiKeyAuth = true
 */

const ApiKey      = require('../models/ApiKey');
const User        = require('../models/User');
const AppError    = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const logger      = require('../utils/logger');

/**
 * Extract raw API key from header.
 * Accepts:
 *   1. x-api-key: ak_live_...
 *   2. Authorization: ApiKey ak_live_...
 */
function extractApiKey(req) {
  if (req.headers['x-api-key']) {
    return req.headers['x-api-key'].trim();
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('ApiKey ')) {
    return authHeader.slice(7).trim();
  }

  return null;
}

/**
 * Middleware: require a valid API key.
 */
const requireApiKey = asyncHandler(async (req, res, next) => {
  const rawKey = extractApiKey(req);

  if (!rawKey) {
    return next(new AppError('API key is missing. Provide via x-api-key header.', 401));
  }

  const keyHash = ApiKey.hashKey(rawKey);

  // Find active key
  const keyDoc = await ApiKey.findOne({
    keyHash,
    isActive: true,
  }).select('+keyHash');

  if (!keyDoc) {
    return next(new AppError('Invalid or deactivated API key.', 401));
  }

  // Check expiration
  if (keyDoc.expiresAt && keyDoc.expiresAt < new Date()) {
    return next(new AppError('API key has expired.', 401));
  }

  // Check IP allowlist if configured
  if (keyDoc.allowedIps && keyDoc.allowedIps.length > 0) {
    const clientIp = req.ip || req.connection.remoteAddress;
    const isAllowed = keyDoc.allowedIps.some((ip) => ip === clientIp || ip === '127.0.0.1');
    if (!isAllowed) {
      logger.warn('API Key IP restriction blocked request', {
        keyId: keyDoc._id,
        clientIp,
      });
      return next(new AppError('Request IP is not authorized for this API key.', 403));
    }
  }

  // Load associated user
  const user = await User.findById(keyDoc.user).select('-password');
  if (!user || !user.isActive) {
    return next(new AppError('User associated with this API key no longer exists or is inactive.', 401));
  }

  // Update lastUsedAt in the background (fire-and-forget)
  ApiKey.updateOne({ _id: keyDoc._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});

  req.apiKey = keyDoc;
  req.user = user;
  req.isApiKeyAuth = true;

  next();
});

/**
 * Permission guard for API key scopes.
 * Usage:
 *   requireApiKeyScope('read:products', 'write:orders')
 */
const requireApiKeyScope = (...requiredScopes) => (req, res, next) => {
  if (!req.apiKey) {
    return next(new AppError('API key authentication required.', 401));
  }

  const userPermissions = req.apiKey.permissions || [];
  // Admin wildcard permission
  if (userPermissions.includes('*') || userPermissions.includes('admin')) {
    return next();
  }

  const hasAllScopes = requiredScopes.every((scope) => userPermissions.includes(scope));
  if (!hasAllScopes) {
    return next(
      new AppError(
        `API key lacks required scope(s): ${requiredScopes.join(', ')}`,
        403
      )
    );
  }

  next();
};

module.exports = {
  extractApiKey,
  requireApiKey,
  requireApiKeyScope,
};
