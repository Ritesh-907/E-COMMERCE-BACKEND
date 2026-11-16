'use strict';

/**
 * controllers/apiKey.controller.js — API Key Management Controller
 * =================================================================
 * Enables users & developers to create, list, rotate, and revoke API keys.
 */

const ApiKey       = require('../models/ApiKey');
const asyncHandler = require('../utils/asyncHandler');
const AppError     = require('../utils/AppError');
const { successResponse, createdResponse } = require('../utils/response');
const logger       = require('../utils/logger');

// ── GET /api/v1/api-keys ──────────────────────────────────────────────────────

/**
 * List all API keys belonging to the authenticated user.
 * Returns metadata (name, keyPrefix, permissions, expiresAt, lastUsedAt),
 * NEVER the raw secret.
 */
exports.getMyApiKeys = asyncHandler(async (req, res) => {
  const keys = await ApiKey.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .select('name keyPrefix permissions allowedIps isActive expiresAt lastUsedAt createdAt');

  successResponse(res, { keys }, 'API keys retrieved.');
});

// ── POST /api/v1/api-keys ─────────────────────────────────────────────────────

/**
 * Create a new API key.
 * Returns the raw key ONCE in the response.
 *
 * Body: { name, permissions, allowedIps, expiresInDays, env }
 */
exports.createApiKey = asyncHandler(async (req, res) => {
  const { name, permissions, allowedIps, expiresInDays, env = 'live' } = req.body;

  if (!name) {
    throw new AppError('API key name is required.', 400);
  }

  const { rawKey, keyHash, keyPrefix } = ApiKey.generateKey(env);

  let expiresAt = null;
  if (expiresInDays && Number(expiresInDays) > 0) {
    expiresAt = new Date(Date.now() + Number(expiresInDays) * 24 * 60 * 60 * 1000);
  }

  const apiKeyDoc = await ApiKey.create({
    name,
    user: req.user._id,
    keyHash,
    keyPrefix,
    permissions: Array.isArray(permissions) && permissions.length > 0
      ? permissions
      : ['read:products', 'read:orders'],
    allowedIps: Array.isArray(allowedIps) ? allowedIps : [],
    expiresAt,
  });

  logger.info('API key generated', { userId: req.user._id, keyId: apiKeyDoc._id });

  createdResponse(
    res,
    {
      apiKey: {
        id:          apiKeyDoc._id,
        name:        apiKeyDoc.name,
        keyPrefix:   apiKeyDoc.keyPrefix,
        permissions: apiKeyDoc.permissions,
        expiresAt:   apiKeyDoc.expiresAt,
        createdAt:   apiKeyDoc.createdAt,
      },
      rawKey,
      warning: 'Store this raw API key safely now. It will NEVER be shown again.',
    },
    'API key created successfully.'
  );
});

// ── POST /api/v1/api-keys/:id/rotate ──────────────────────────────────────────

/**
 * Rotate an existing API key:
 * Replaces the secret with a fresh raw key while preserving permissions and name.
 */
exports.rotateApiKey = asyncHandler(async (req, res) => {
  const keyDoc = await ApiKey.findOne({ _id: req.params.id, user: req.user._id });

  if (!keyDoc) {
    throw new AppError('API key not found.', 404);
  }

  const env = keyDoc.keyPrefix.startsWith('ak_test') ? 'test' : 'live';
  const { rawKey, keyHash, keyPrefix } = ApiKey.generateKey(env);

  keyDoc.keyHash    = keyHash;
  keyDoc.keyPrefix  = keyPrefix;
  keyDoc.lastUsedAt = null;
  await keyDoc.save();

  logger.info('API key rotated', { userId: req.user._id, keyId: keyDoc._id });

  successResponse(
    res,
    {
      apiKey: {
        id:        keyDoc._id,
        name:      keyDoc.name,
        keyPrefix: keyDoc.keyPrefix,
      },
      rawKey,
      warning: 'Store this new raw API key safely now. The previous key is immediately revoked.',
    },
    'API key rotated successfully.'
  );
});

// ── DELETE /api/v1/api-keys/:id ───────────────────────────────────────────────

/**
 * Revoke/delete an API key.
 */
exports.revokeApiKey = asyncHandler(async (req, res) => {
  const keyDoc = await ApiKey.findOneAndDelete({ _id: req.params.id, user: req.user._id });

  if (!keyDoc) {
    throw new AppError('API key not found.', 404);
  }

  logger.info('API key revoked/deleted', { userId: req.user._id, keyId: req.params.id });

  successResponse(res, null, 'API key has been revoked and deleted.');
});
