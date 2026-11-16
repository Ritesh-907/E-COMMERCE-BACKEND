'use strict';

/**
 * models/RefreshToken.js — Refresh Token & Active Session Model
 * =============================================================
 * Stores SHA-256 hashes of refresh tokens — NEVER the raw JWT.
 * Acts as the authoritative session record with device fingerprinting.
 * TTL index auto-deletes expired documents at the DB level.
 */

const mongoose = require('mongoose');

// ── DeviceInfoSchema ──────────────────────────────────────────────────────────

const DeviceInfoSchema = new mongoose.Schema(
  {
    browser: { type: String, default: 'Unknown' },
    os:      { type: String, default: 'Unknown' },
    device:  { type: String, default: 'Desktop' },
    type:    { type: String, default: 'desktop' }, // mobile, tablet, desktop
  },
  { _id: false }
);

// ── RefreshTokenSchema ────────────────────────────────────────────────────────

const RefreshTokenSchema = new mongoose.Schema(
  {
    // SHA-256 hash of the raw JWT refresh token
    token: {
      type:     String,
      required: [true, 'Token hash is required.'],
      unique:   true,
    },

    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'Token must belong to a user.'],
    },

    expiresAt: {
      type:     Date,
      required: [true, 'Expiry date is required.'],
    },

    isRevoked: {
      type:    Boolean,
      default: false,
    },

    // Device fingerprinting & session management
    deviceId:   { type: String, default: '' },
    deviceInfo: { type: DeviceInfoSchema, default: () => ({}) },
    userAgent:  { type: String, default: '' },
    ip:         { type: String, default: '' },
    lastActive: { type: Date,   default: Date.now },
  },
  {
    timestamps: true,
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

// Fast token lookup (used on every token refresh)
RefreshTokenSchema.index({ token: 1 }, { unique: true });

// Fast revocation & session querying for a user
RefreshTokenSchema.index({ user: 1, isRevoked: 1, expiresAt: 1 });
RefreshTokenSchema.index({ user: 1, deviceId: 1 });

// TTL index: MongoDB auto-deletes documents when expiresAt passes.
RefreshTokenSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

// ── Statics ───────────────────────────────────────────────────────────────────

/**
 * Find a valid (not revoked, not expired) refresh token by its hash.
 *
 * @param  {string} tokenHash — SHA-256 hex digest
 * @returns {Promise<Document|null>}
 */
RefreshTokenSchema.statics.findValid = function (tokenHash) {
  return this.findOne({
    token:     tokenHash,
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  });
};

/**
 * Revoke a single token by its hash (mark isRevoked = true).
 *
 * @param  {string} tokenHash
 * @returns {Promise<object>} result of updateOne
 */
RefreshTokenSchema.statics.revokeToken = function (tokenHash) {
  return this.updateOne({ token: tokenHash }, { $set: { isRevoked: true } });
};

/**
 * Revoke a specific session by document ID for a given user.
 *
 * @param  {string} sessionId
 * @param  {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<object>}
 */
RefreshTokenSchema.statics.revokeSessionById = function (sessionId, userId) {
  return this.updateOne(
    { _id: sessionId, user: userId },
    { $set: { isRevoked: true } }
  );
};

/**
 * Revoke all sessions for a user EXCEPT the current session.
 *
 * @param  {string|mongoose.Types.ObjectId} userId
 * @param  {string} currentTokenHash
 * @returns {Promise<object>}
 */
RefreshTokenSchema.statics.revokeOtherSessions = function (userId, currentTokenHash) {
  return this.updateMany(
    { user: userId, token: { $ne: currentTokenHash }, isRevoked: false },
    { $set: { isRevoked: true } }
  );
};

/**
 * Revoke ALL refresh tokens/sessions for a user.
 *
 * @param  {mongoose.Types.ObjectId|string} userId
 * @returns {Promise<object>} result of updateMany
 */
RefreshTokenSchema.statics.revokeAllForUser = function (userId) {
  return this.updateMany({ user: userId }, { $set: { isRevoked: true } });
};

// ─────────────────────────────────────────────────────────────────────────────

const RefreshToken = mongoose.model('RefreshToken', RefreshTokenSchema);
module.exports = RefreshToken;
