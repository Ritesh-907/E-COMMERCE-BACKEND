'use strict';

/**
 * services/mfa.service.js – TOTP Multi-Factor Authentication
 * ============================================================
 * Implements the full MFA lifecycle using standard CommonJS libraries:
 *
 *  1. generateSetupSecret()    – create a TOTP secret + QR code URI for the user
 *  2. verifyAndEnableMfa()     – confirm first TOTP code, persist secret, generate backup codes
 *  3. verifyTotpCode()         – validate a live TOTP code (login step-2)
 *  4. verifyBackupCode()       – consume a one-time backup code (login step-2 fallback)
 *  5. disableMfa()             – turn MFA off after password re-confirmation
 *  6. regenerateBackupCodes()  – replace all backup codes (security wipe)
 */

const crypto    = require('crypto');
const speakeasy = require('speakeasy');
const QRCode    = require('qrcode');
const User      = require('../models/User');
const AppError  = require('../utils/AppError');
const logger    = require('../utils/logger');

// ── Backup code constants ─────────────────────────────────────────────────────
const BACKUP_CODE_COUNT = 10;
const BACKUP_CODE_BYTES = 8;   // → 16 uppercase hex chars per code

// ── Internal helpers ──────────────────────────────────────────────────────────

function hashCode(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function generateBackupCodes() {
  const rawCodes      = [];
  const hashedEntries = [];

  for (let i = 0; i < BACKUP_CODE_COUNT; i++) {
    const raw = crypto.randomBytes(BACKUP_CODE_BYTES).toString('hex').toUpperCase();
    rawCodes.push(raw);
    hashedEntries.push({ codeHash: hashCode(raw), used: false });
  }

  return { rawCodes, hashedEntries };
}

// ── generateSetupSecret ───────────────────────────────────────────────────────

/**
 * Step 1 of MFA setup.
 * Generates Base32 secret + otpauth URL + QR data URI.
 */
async function generateSetupSecret(user, appName = process.env.APP_NAME || 'EcommerceAPI') {
  const secretObj = speakeasy.generateSecret({
    length: 20,
    name: `${appName}:${user.email}`,
    issuer: appName,
  });

  const secret     = secretObj.base32;
  const otpauthUrl = secretObj.otpauth_url;

  user.mfaTempSecret = secret;

  let qrDataUri;
  try {
    qrDataUri = await QRCode.toDataURL(otpauthUrl);
  } catch (err) {
    logger.error('MFA: QR code generation failed', { userId: user._id, error: err.message });
    throw new AppError('Failed to generate QR code. Please try again.', 500);
  }

  logger.info('MFA setup secret generated', { userId: user._id });
  return { otpauthUrl, qrDataUri, secret };
}

// ── verifyAndEnableMfa ────────────────────────────────────────────────────────

/**
 * Step 2 of MFA setup: validates first TOTP code and enables MFA.
 */
async function verifyAndEnableMfa(user, totpCode) {
  if (!user.mfaTempSecret) {
    throw new AppError('MFA setup has not been started. Please request a new setup QR code.', 400);
  }

  const isValid = speakeasy.totp.verify({
    secret:   user.mfaTempSecret,
    encoding: 'base32',
    token:    totpCode,
    window:   1, // ±30s window
  });

  if (!isValid) {
    logger.warn('MFA setup: invalid TOTP code', { userId: user._id });
    throw new AppError('Invalid verification code. Please try again.', 400);
  }

  const { rawCodes, hashedEntries } = generateBackupCodes();

  user.mfaSecret      = user.mfaTempSecret;
  user.mfaTempSecret  = undefined;
  user.mfaEnabled     = true;
  user.mfaBackupCodes = hashedEntries;

  logger.info('MFA enabled', { userId: user._id });
  return { rawBackupCodes: rawCodes };
}

// ── verifyTotpCode ────────────────────────────────────────────────────────────

/**
 * Verify a live TOTP code.
 */
async function verifyTotpCode(user, totpCode) {
  if (!user.mfaSecret) return false;

  return speakeasy.totp.verify({
    secret:   user.mfaSecret,
    encoding: 'base32',
    token:    totpCode,
    window:   1,
  });
}

// ── verifyBackupCode ──────────────────────────────────────────────────────────

function verifyBackupCode(user, rawCode) {
  if (!user.mfaBackupCodes || user.mfaBackupCodes.length === 0) return false;

  const normalised = rawCode.trim().toUpperCase();
  const hashed     = hashCode(normalised);

  const entry = user.mfaBackupCodes.find(
    (c) => c.codeHash === hashed && !c.used
  );

  if (!entry) return false;

  entry.used = true;
  logger.info('MFA backup code consumed', { userId: user._id });
  return true;
}

// ── disableMfa ────────────────────────────────────────────────────────────────

function disableMfa(user) {
  user.mfaEnabled     = false;
  user.mfaSecret      = undefined;
  user.mfaTempSecret  = undefined;
  user.mfaBackupCodes = [];
  logger.info('MFA disabled', { userId: user._id });
}

// ── regenerateBackupCodes ─────────────────────────────────────────────────────

function regenerateBackupCodes(user) {
  if (!user.mfaEnabled) {
    throw new AppError('MFA is not enabled on this account.', 400);
  }

  const { rawCodes, hashedEntries } = generateBackupCodes();
  user.mfaBackupCodes = hashedEntries;

  logger.info('MFA backup codes regenerated', { userId: user._id });
  return { rawBackupCodes: rawCodes };
}

module.exports = {
  generateSetupSecret,
  verifyAndEnableMfa,
  verifyTotpCode,
  verifyBackupCode,
  disableMfa,
  regenerateBackupCodes,
};
