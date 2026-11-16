'use strict';

/**
 * services/auth.service.js — Authentication Business Logic
 * ===========================================================
 * Handles refresh token lifecycle & device session management:
 *   generate → rotate → revoke → revoke-all → list-sessions
 *
 * Raw JWT refresh tokens are NEVER stored in the DB.
 * Only their SHA-256 hash is persisted.
 */

const RefreshToken  = require('../models/RefreshToken');
const AppError      = require('../utils/AppError');
const { hashToken } = require('../utils/tokenUtils');
const { parseUserAgent, generateDeviceFingerprint } = require('../utils/device');
const {
  signAccessToken,
  signRefreshToken,
} = require('../config/jwt');
const logger = require('../utils/logger');

// Refresh token lifetime — must match jwtConfig.refreshExpire in config/jwt.js
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// ── generateTokenPair ────────────────────────────────────────────────────────

/**
 * Sign a new access + refresh token pair and persist the hashed refresh token
 * with device fingerprinting.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @param {string} [userAgent='']
 * @param {string} [ip='']
 * @param {string} [clientDeviceId='']
 * @returns {Promise<{ accessToken: string, refreshToken: string, session: object }>}
 */
async function generateTokenPair(userId, userAgent = '', ip = '', clientDeviceId = '') {
  const accessToken  = signAccessToken({ id: userId.toString() });
  const refreshToken = signRefreshToken({ id: userId.toString() });

  // Store the HASH — raw token never touches the DB
  const hashedToken  = hashToken(refreshToken);
  const deviceInfo   = parseUserAgent(userAgent);
  const deviceId     = generateDeviceFingerprint(userAgent, ip, clientDeviceId);

  const sessionDoc = await RefreshToken.create({
    token:      hashedToken,
    user:       userId,
    expiresAt:  new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    userAgent:  userAgent || '',
    ip:         ip        || '',
    deviceId,
    deviceInfo,
    lastActive: new Date(),
  });

  logger.debug('Token pair & session generated', { userId, deviceId });

  return {
    accessToken,
    refreshToken,
    session: sessionDoc,
  };
}

// ── verifyAndGetRefreshToken ─────────────────────────────────────────────────

/**
 * Verify a raw refresh token against the DB.
 * Throws AppError(401) if not found, revoked, or expired.
 *
 * @param {string} rawToken
 * @returns {Promise<RefreshToken document>}
 */
async function verifyAndGetRefreshToken(rawToken) {
  const hashedToken = hashToken(rawToken);

  const tokenDoc = await RefreshToken.findValid(hashedToken);

  if (!tokenDoc) {
    throw new AppError(
      'Invalid or expired refresh token. Please log in again.',
      401
    );
  }

  return tokenDoc;
}

// ── rotateRefreshToken ───────────────────────────────────────────────────────

/**
 * Revoke the old refresh token and issue a fresh pair.
 * Updates lastActive on the new token while preserving device info.
 *
 * @param {string} rawOldToken
 * @param {string|mongoose.Types.ObjectId} userId
 * @param {string} [userAgent='']
 * @param {string} [ip='']
 * @param {string} [clientDeviceId='']
 * @returns {Promise<{ accessToken: string, refreshToken: string }>}
 */
async function rotateRefreshToken(rawOldToken, userId, userAgent = '', ip = '', clientDeviceId = '') {
  // Revoke old token
  const hashedOld = hashToken(rawOldToken);
  await RefreshToken.revokeToken(hashedOld);

  // Issue new pair
  const tokens = await generateTokenPair(userId, userAgent, ip, clientDeviceId);

  logger.debug('Refresh token rotated', { userId });

  return tokens;
}

// ── revokeToken ──────────────────────────────────────────────────────────────

/**
 * Revoke a single refresh token (logout).
 *
 * @param {string} rawToken
 * @returns {Promise<void>}
 */
async function revokeToken(rawToken) {
  try {
    const hashedToken = hashToken(rawToken);
    await RefreshToken.revokeToken(hashedToken);
  } catch (err) {
    logger.warn('revokeToken: failed to revoke token', { error: err.message });
  }
}

// ── revokeAllUserTokens ──────────────────────────────────────────────────────

/**
 * Revoke ALL refresh tokens/sessions for a user.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<void>}
 */
async function revokeAllUserTokens(userId) {
  await RefreshToken.revokeAllForUser(userId);
  logger.info('All refresh tokens revoked', { userId });
}

// ── getActiveSessions ────────────────────────────────────────────────────────

/**
 * List all active (unrevoked, non-expired) sessions for a user.
 * Marks the session that matches currentRawToken as isCurrent: true.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @param {string} [currentRawToken='']
 * @returns {Promise<Array<object>>}
 */
async function getActiveSessions(userId, currentRawToken = '') {
  const currentHash = currentRawToken ? hashToken(currentRawToken) : '';

  const sessions = await RefreshToken.find({
    user:      userId,
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  })
    .sort({ lastActive: -1 })
    .select('_id deviceId deviceInfo ip userAgent lastActive createdAt');

  return sessions.map((s) => ({
    id:         s._id,
    deviceId:   s.deviceId,
    deviceInfo: s.deviceInfo,
    ip:         s.ip,
    userAgent:  s.userAgent,
    lastActive: s.lastActive,
    createdAt:  s.createdAt,
    isCurrent:  currentHash ? s.token === currentHash : false,
  }));
}

// ── revokeSession ────────────────────────────────────────────────────────────

/**
 * Revoke a specific session by its ID for a given user.
 *
 * @param {string} sessionId
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<boolean>}
 */
async function revokeSession(sessionId, userId) {
  const result = await RefreshToken.revokeSessionById(sessionId, userId);
  return result.modifiedCount > 0;
}

// ── revokeOtherSessions ──────────────────────────────────────────────────────

/**
 * Revoke all sessions for a user EXCEPT the current session.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @param {string} currentRawToken
 * @returns {Promise<number>} count of sessions revoked
 */
async function revokeOtherSessions(userId, currentRawToken) {
  if (!currentRawToken) {
    throw new AppError('Current session token is required to retain current session.', 400);
  }

  const currentHash = hashToken(currentRawToken);
  const result = await RefreshToken.revokeOtherSessions(userId, currentHash);
  return result.modifiedCount || 0;
}

// ─────────────────────────────────────────────────────────────────────────────

module.exports = {
  generateTokenPair,
  verifyAndGetRefreshToken,
  rotateRefreshToken,
  revokeToken,
  revokeAllUserTokens,
  getActiveSessions,
  revokeSession,
  revokeOtherSessions,
};
