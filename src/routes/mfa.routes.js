'use strict';

/**
 * routes/mfa.routes.js – MFA Management Routes
 * ==============================================
 * Base path (mounted in index.js): /api/v1/mfa
 *
 * All routes require a valid access token (protect middleware).
 *
 * Route map:
 *   GET    /api/v1/mfa/status           → mfaController.getStatus
 *   POST   /api/v1/mfa/setup            → mfaController.setup
 *   POST   /api/v1/mfa/verify-setup     → mfaController.verifySetup
 *   POST   /api/v1/mfa/verify           → mfaController.verifyLogin  (public – uses mfaToken)
 *   DELETE /api/v1/mfa/disable          → mfaController.disable
 *   POST   /api/v1/mfa/backup-codes     → mfaController.regenerateBackupCodes
 */

const express       = require('express');
const mfaController = require('../controllers/mfa.controller');
const { protect }   = require('../middleware/auth.middleware');
const { validate }  = require('../middleware/validate.middleware');
const { auditLog }  = require('../middleware/audit.middleware');
const { mfaLimiter } = require('../config/rateLimit');
const {
  verifySetupSchema,
  verifyLoginSchema,
  disableMfaSchema,
  regenerateBackupCodesSchema,
} = require('../validators/mfa.validator');

const router = express.Router();

// ── Public endpoint (uses mfaToken, not full access token) ──────────────────

/**
 * POST /api/v1/mfa/verify
 * Step-2 of login for MFA-enabled users.
 * Accepts a short-lived mfaToken + totpCode or backupCode.
 * Returns a full access token + sets refreshToken cookie on success.
 */
router.post(
  '/verify',
  mfaLimiter,
  validate(verifyLoginSchema),
  auditLog('MFA_LOGIN_VERIFY'),
  mfaController.verifyLogin
);

// ── Protected routes (require full session) ──────────────────────────────────

router.use(protect);

// GET /api/v1/mfa/status
router.get('/status', mfaController.getStatus);

// POST /api/v1/mfa/setup – step 1: generate QR code
router.post(
  '/setup',
  auditLog('MFA_SETUP_STARTED'),
  mfaController.setup
);

// POST /api/v1/mfa/verify-setup – step 2: confirm first TOTP → enable MFA
router.post(
  '/verify-setup',
  mfaLimiter,
  validate(verifySetupSchema),
  auditLog('MFA_ENABLED'),
  mfaController.verifySetup
);

// DELETE /api/v1/mfa/disable – turn off MFA (requires password + TOTP/backup)
router.delete(
  '/disable',
  validate(disableMfaSchema),
  auditLog('MFA_DISABLED'),
  mfaController.disable
);

// POST /api/v1/mfa/backup-codes – regenerate backup codes (requires TOTP)
router.post(
  '/backup-codes',
  validate(regenerateBackupCodesSchema),
  auditLog('MFA_BACKUP_CODES_REGENERATED'),
  mfaController.regenerateBackupCodes
);

module.exports = router;
