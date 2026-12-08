'use strict';

/**
 * controllers/mfa.controller.js – MFA Management Endpoints
 * ==========================================================
 * All routes require `protect` middleware (req.user is set).
 *
 * Endpoints:
 *   POST   /api/v1/mfa/setup            – generate QR code + temp secret
 *   POST   /api/v1/mfa/verify-setup     – confirm first TOTP, enable MFA, get backup codes
 *   POST   /api/v1/mfa/verify           – validate TOTP or backup code at login (step 2)
 *   DELETE /api/v1/mfa/disable          – turn MFA off (requires password + TOTP/backup)
 *   POST   /api/v1/mfa/backup-codes     – regenerate backup codes (requires TOTP)
 *   GET    /api/v1/mfa/status           – return mfaEnabled flag for the caller
 */

const User         = require('../models/User');
const mfaService   = require('../services/mfa.service');
const authService  = require('../services/auth.service');
const cacheService = require('../services/cache.service');
const asyncHandler = require('../utils/asyncHandler');
const AppError     = require('../utils/AppError');
const { successResponse, createdResponse } = require('../utils/response');
const logger       = require('../utils/logger');

// ── Cookie options (mirrors auth.controller.js) ──────────────────────────────
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure:   process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge:   7 * 24 * 60 * 60 * 1000, // 7 days
};

// ── GET /mfa/status ──────────────────────────────────────────────────────────

/**
 * Returns whether MFA is enabled for the authenticated user.
 * Reads directly from MongoDB so cached session user snapshots never show stale status.
 */
exports.getStatus = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+mfaEnabled');
  successResponse(res, { mfaEnabled: Boolean(user?.mfaEnabled) }, 'MFA status retrieved.');
});

// ── POST /mfa/setup ──────────────────────────────────────────────────────────

/**
 * Initiates MFA setup.
 * Generates a fresh TOTP secret + QR code for the user to scan.
 * Does NOT enable MFA yet – the user must confirm with /mfa/verify-setup.
 *
 * Can be called repeatedly (e.g. if the user wants a fresh QR code)
 * before confirming – each call overwrites mfaTempSecret.
 */
exports.setup = asyncHandler(async (req, res) => {
  // Load full user with mfaTempSecret writable (not select:false block)
  const user = await User.findById(req.user._id).select(
    '+mfaTempSecret +mfaSecret +mfaEnabled'
  );

  if (user.mfaEnabled) {
    throw new AppError(
      'MFA is already enabled on your account. Disable it first to re-configure.',
      400
    );
  }

  const { otpauthUrl, qrDataUri, secret } = await mfaService.generateSetupSecret(user);
  await user.save({ validateBeforeSave: false });

  logger.info('MFA setup initiated', { userId: user._id });

  // Return the OTP auth URI (for manual entry) and QR code (for scanning).
  // The raw secret is also returned so power users can enter it manually.
  createdResponse(
    res,
    { otpauthUrl, qrDataUri, secret },
    'Scan the QR code with your authenticator app, then confirm with POST /mfa/verify-setup.'
  );
});

// ── POST /mfa/verify-setup ───────────────────────────────────────────────────

/**
 * Step 2 of MFA setup – the user submits their first TOTP code to prove
 * the authenticator app is configured correctly.
 *
 * On success:
 *  - MFA is enabled
 *  - 10 backup codes are generated and returned (shown ONCE)
 *
 * Body: { totpCode: "123456" }
 */
exports.verifySetup = asyncHandler(async (req, res) => {
  const { totpCode } = req.body;

  if (!totpCode) {
    throw new AppError('totpCode is required.', 400);
  }

  // Load MFA fields (all select:false)
  const user = await User.findById(req.user._id).select(
    '+mfaTempSecret +mfaSecret +mfaEnabled +mfaBackupCodes'
  );

  const { rawBackupCodes } = await mfaService.verifyAndEnableMfa(user, totpCode);
  await user.save({ validateBeforeSave: false });
  await cacheService.del(`user:${user._id}`);

  logger.info('MFA setup confirmed and enabled', { userId: user._id });

  successResponse(
    res,
    {
      message:     'MFA enabled successfully.',
      backupCodes: rawBackupCodes,
      warning:     'Save these backup codes now – they will NOT be shown again.',
    },
    'MFA has been enabled on your account.'
  );
});

// ── POST /mfa/verify ─────────────────────────────────────────────────────────

/**
 * Step 2 of the login flow for MFA-enabled users.
 *
 * The client POSTs here with a short-lived `mfaToken` (issued by the login
 * endpoint when mfaEnabled === true) + either a TOTP code or a backup code.
 * On success, a full token pair (access + refresh) is issued.
 *
 * Body: { mfaToken, totpCode } OR { mfaToken, backupCode }
 *
 * The `mfaToken` is a short-lived JWT (5 min) signed with the access secret
 * and carrying { id, mfaPending: true }. It is distinct from the full access
 * token so the client cannot call protected APIs until MFA is complete.
 */
exports.verifyLogin = asyncHandler(async (req, res) => {
  const { mfaToken, totpCode, backupCode } = req.body;

  if (!mfaToken) {
    throw new AppError('mfaToken is required.', 400);
  }

  if (!totpCode && !backupCode) {
    throw new AppError('Either totpCode or backupCode is required.', 400);
  }

  // Validate the MFA-pending token
  const { verifyAccessToken } = require('../config/jwt');
  let decoded;
  try {
    decoded = verifyAccessToken(mfaToken);
  } catch {
    throw new AppError('MFA token is invalid or expired. Please log in again.', 401);
  }

  if (!decoded.mfaPending) {
    throw new AppError('This token is not an MFA-pending token.', 400);
  }

  // Load user with all MFA fields
  const user = await User.findById(decoded.id).select(
    '+mfaSecret +mfaEnabled +mfaBackupCodes +isActive'
  );

  if (!user || !user.isActive) {
    throw new AppError('User not found or account has been deactivated.', 401);
  }

  if (!user.mfaEnabled) {
    throw new AppError('MFA is not enabled on this account.', 400);
  }

  let verified = false;
  let usedBackupCode = false;

  if (totpCode) {
    verified = await mfaService.verifyTotpCode(user, totpCode);
  } else if (backupCode) {
    verified = mfaService.verifyBackupCode(user, backupCode);
    if (verified) usedBackupCode = true;
  }

  if (!verified) {
    logger.warn('MFA login: invalid code attempt', { userId: user._id });
    throw new AppError('Invalid verification code. Please try again.', 401);
  }

  // Persist used backup code flag (if applicable)
  if (usedBackupCode) {
    await user.save({ validateBeforeSave: false });
  }

  // Update last login timestamp
  user.lastLogin = new Date();
  await user.save({ validateBeforeSave: false });

  // Issue full token pair
  const clientDeviceId = req.headers['x-device-id'] || '';
  const { accessToken, refreshToken, session } = await authService.generateTokenPair(
    user._id,
    req.headers['user-agent'],
    req.ip,
    clientDeviceId
  );

  res.cookie('refreshToken', refreshToken, COOKIE_OPTIONS);

  logger.info('MFA login verified – full session issued', {
    userId: user._id,
    method: usedBackupCode ? 'backup_code' : 'totp',
  });

  successResponse(
    res,
    {
      accessToken,
      usedBackupCode,
      ...(usedBackupCode && {
        backupCodeWarning: 'You used a backup code. Consider regenerating your codes.',
      }),
    },
    'MFA verification successful.'
  );
});

// ── DELETE /mfa/disable ──────────────────────────────────────────────────────

/**
 * Disables MFA after the user confirms their identity with:
 *   - their current password, AND
 *   - a valid TOTP code (or backup code)
 *
 * Body: { password, totpCode } OR { password, backupCode }
 */
exports.disable = asyncHandler(async (req, res) => {
  const { password, totpCode, backupCode } = req.body;

  if (!password) throw new AppError('password is required to disable MFA.', 400);
  if (!totpCode && !backupCode) {
    throw new AppError('Either totpCode or backupCode is required.', 400);
  }

  // Load password + MFA fields
  const user = await User.findById(req.user._id).select(
    '+password +mfaEnabled +mfaSecret +mfaBackupCodes'
  );

  if (!user.mfaEnabled) {
    throw new AppError('MFA is not enabled on your account.', 400);
  }

  // Verify password
  const passwordOk = await user.comparePassword(password);
  if (!passwordOk) {
    throw new AppError('Incorrect password.', 401);
  }

  // Verify TOTP or backup code
  let verified = false;
  if (totpCode)   verified = await mfaService.verifyTotpCode(user, totpCode);
  if (backupCode) verified = mfaService.verifyBackupCode(user, backupCode);

  if (!verified) {
    throw new AppError('Invalid verification code.', 401);
  }

  mfaService.disableMfa(user);
  await user.save({ validateBeforeSave: false });
  await cacheService.del(`user:${user._id}`);

  logger.info('MFA disabled by user', { userId: user._id });

  // Revoke all sessions – force re-login without MFA
  await authService.revokeAllUserTokens(user._id);

  successResponse(res, null, 'MFA has been disabled. All sessions have been invalidated. Please log in again.');
});

// ── POST /mfa/backup-codes ───────────────────────────────────────────────────

/**
 * Regenerate all backup codes.
 * Requires a valid TOTP code to prevent an attacker with just a session from
 * gaining a fresh set of codes.
 *
 * Body: { totpCode }
 */
exports.regenerateBackupCodes = asyncHandler(async (req, res) => {
  const { totpCode } = req.body;

  if (!totpCode) throw new AppError('totpCode is required.', 400);

  const user = await User.findById(req.user._id).select(
    '+mfaEnabled +mfaSecret +mfaBackupCodes'
  );

  if (!user.mfaEnabled) {
    throw new AppError('MFA is not enabled on your account.', 400);
  }

  const valid = await mfaService.verifyTotpCode(user, totpCode);
  if (!valid) throw new AppError('Invalid TOTP code.', 401);

  const { rawBackupCodes } = mfaService.regenerateBackupCodes(user);
  await user.save({ validateBeforeSave: false });

  logger.info('MFA backup codes regenerated', { userId: user._id });

  successResponse(
    res,
    {
      backupCodes: rawBackupCodes,
      warning: 'Save these backup codes now – they will NOT be shown again.',
    },
    'Backup codes regenerated. Your old codes are now invalid.'
  );
});
