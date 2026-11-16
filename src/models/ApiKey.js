'use strict';

/**
 * models/ApiKey.js — API Key Schema & Model
 * ===========================================
 * Stores SHA-256 hashed API keys for machine-to-machine clients,
 * external webhooks, and third-party integrations.
 *
 * Pattern:
 *  - Key format: `ak_live_<random_bytes>` or `ak_test_<random_bytes>`
 *  - Stored: SHA-256 hash of the full secret key (NEVER the raw secret)
 *  - Masked prefix stored (e.g. `ak_live_...48fc`) for identification
 */

const mongoose = require('mongoose');
const crypto   = require('crypto');

const ApiKeySchema = new mongoose.Schema(
  {
    name: {
      type:      String,
      required:  [true, 'API Key name/description is required.'],
      trim:      true,
      maxlength: [100, 'Name cannot exceed 100 characters.'],
    },

    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'API key must belong to a user.'],
    },

    // SHA-256 hash of the raw API key secret
    keyHash: {
      type:     String,
      required: true,
      unique:   true,
      select:   false, // Never returned in normal queries
    },

    // First and last few chars for UI display, e.g. "ak_live_a1b2...9f8e"
    keyPrefix: {
      type:     String,
      required: true,
    },

    // Scopes/permissions granted to this key
    permissions: {
      type:    [String],
      default: ['read:products', 'read:orders'],
    },

    // Optional IP allowlist (empty array = any IP permitted)
    allowedIps: {
      type:    [String],
      default: [],
    },

    isActive: {
      type:    Boolean,
      default: true,
    },

    expiresAt: {
      type:    Date,
      default: null, // null = never expires
    },

    lastUsedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

ApiKeySchema.index({ keyHash: 1 }, { unique: true });
ApiKeySchema.index({ user: 1, isActive: 1 });
ApiKeySchema.index({ expiresAt: 1 }, { sparse: true });

// ── Statics & Helpers ─────────────────────────────────────────────────────────

/**
 * Generate a new raw API key and its hash.
 * Returns { rawKey, keyHash, keyPrefix }
 *
 * @param  {'live'|'test'} [env='live']
 * @returns {{ rawKey: string, keyHash: string, keyPrefix: string }}
 */
ApiKeySchema.statics.generateKey = function (env = 'live') {
  const randomHex = crypto.randomBytes(24).toString('hex');
  const rawKey    = `ak_${env}_${randomHex}`;
  const keyHash   = crypto.createHash('sha256').update(rawKey).digest('hex');
  const keyPrefix = `${rawKey.slice(0, 12)}...${rawKey.slice(-4)}`;

  return { rawKey, keyHash, keyPrefix };
};

/**
 * Hash an incoming raw API key.
 *
 * @param  {string} rawKey
 * @returns {string} SHA-256 hex digest
 */
ApiKeySchema.statics.hashKey = function (rawKey) {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
};

const ApiKey = mongoose.model('ApiKey', ApiKeySchema);
module.exports = ApiKey;
