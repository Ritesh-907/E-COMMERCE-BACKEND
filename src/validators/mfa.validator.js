'use strict';

/**
 * validators/mfa.validator.js – Joi Schemas for MFA Endpoints
 * =============================================================
 */

const Joi = require('joi');

// ── Re-usable field definitions ───────────────────────────────────────────────

/** 6-digit TOTP code (may start with 0) */
const totpCodeField = Joi.string()
  .pattern(/^\d{6}$/)
  .messages({
    'string.pattern.base': 'totpCode must be a 6-digit number.',
    'any.required':        'totpCode is required.',
  });

/** 16-char uppercase hex backup code */
const backupCodeField = Joi.string()
  .pattern(/^[0-9A-F]{16}$/i)
  .uppercase()
  .messages({
    'string.pattern.base': 'backupCode must be a 16-character hexadecimal code.',
    'any.required':        'backupCode is required.',
  });

// ── verifySetupSchema ─────────────────────────────────────────────────────────
// POST /mfa/verify-setup: { totpCode }

const verifySetupSchema = Joi.object({
  totpCode: totpCodeField.required(),
});

// ── verifyLoginSchema ─────────────────────────────────────────────────────────
// POST /mfa/verify: { mfaToken, totpCode } OR { mfaToken, backupCode }

const verifyLoginSchema = Joi.object({
  mfaToken: Joi.string().required().messages({
    'any.required': 'mfaToken is required.',
  }),

  totpCode:   totpCodeField,
  backupCode: backupCodeField,
})
  .or('totpCode', 'backupCode')
  .messages({
    'object.missing': 'Either totpCode or backupCode must be provided.',
  });

// ── disableMfaSchema ──────────────────────────────────────────────────────────
// DELETE /mfa/disable: { password, totpCode } OR { password, backupCode }

const disableMfaSchema = Joi.object({
  password: Joi.string().required().messages({
    'any.required': 'password is required to disable MFA.',
  }),

  totpCode:   totpCodeField,
  backupCode: backupCodeField,
})
  .or('totpCode', 'backupCode')
  .messages({
    'object.missing': 'Either totpCode or backupCode must be provided.',
  });

// ── regenerateBackupCodesSchema ───────────────────────────────────────────────
// POST /mfa/backup-codes: { totpCode }

const regenerateBackupCodesSchema = Joi.object({
  totpCode: totpCodeField.required(),
});

// ─────────────────────────────────────────────────────────────────────────────

module.exports = {
  verifySetupSchema,
  verifyLoginSchema,
  disableMfaSchema,
  regenerateBackupCodesSchema,
};
