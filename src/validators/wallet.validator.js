'use strict';

/**
 * validators/wallet.validator.js — Wallet Validation Schemas
 * ============================================================
 */

const Joi = require('joi');
const { WALLET_TX_TYPE, WALLET_TX_SOURCE } = require('../utils/enums');

const topupSchema = Joi.object({
  amount: Joi.number()
    .positive()
    .min(1)
    .max(10_000)
    .precision(2)
    .required()
    .messages({
      'number.min':   'Minimum top-up amount is $1.00.',
      'number.max':   'Maximum top-up amount is $10,000.00.',
      'any.required': 'Top-up amount is required.',
    }),
});

const walletTransactionsQuerySchema = Joi.object({
  page:   Joi.number().integer().min(1).optional(),
  limit:  Joi.number().integer().min(1).max(100).optional(),
  type:   Joi.string().valid(...Object.values(WALLET_TX_TYPE)).optional(),
  source: Joi.string().valid(...Object.values(WALLET_TX_SOURCE)).optional(),
});

const adminAdjustWalletSchema = Joi.object({
  type: Joi.string()
    .valid(...Object.values(WALLET_TX_TYPE))
    .required()
    .messages({
      'any.only':     'Adjustment type must be credit or debit.',
      'any.required': 'Adjustment type is required.',
    }),

  amount: Joi.number()
    .positive()
    .min(0.01)
    .max(50_000)
    .precision(2)
    .required()
    .messages({
      'number.min':   'Amount must be at least 0.01.',
      'number.max':   'Amount cannot exceed 50,000.',
      'any.required': 'Amount is required.',
    }),

  description: Joi.string()
    .trim()
    .min(3)
    .max(300)
    .required()
    .messages({
      'string.min':   'Reason/description must be at least 3 characters.',
      'any.required': 'Reason/description is required for admin wallet adjustments.',
    }),
});

const freezeWalletSchema = Joi.object({
  isFrozen: Joi.boolean().required().messages({
    'any.required': 'isFrozen boolean is required.',
  }),
});

module.exports = {
  topupSchema,
  walletTransactionsQuerySchema,
  adminAdjustWalletSchema,
  freezeWalletSchema,
};
