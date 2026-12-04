'use strict';

/**
 * routes/wallet.routes.js — Store Credit / Wallet Routes
 * ========================================================
 * Base path (mounted in index.js): /api/v1/wallet
 */

const express = require('express');

const walletController = require('../controllers/wallet.controller');
const { protect }      = require('../middleware/auth.middleware');
const { authorize }    = require('../middleware/authorize.middleware');
const { validate }     = require('../middleware/validate.middleware');
const { auditLog }     = require('../middleware/audit.middleware');
const { idempotency }  = require('../middleware/idempotency.middleware');
const {
  topupSchema,
  walletTransactionsQuerySchema,
  adminAdjustWalletSchema,
  freezeWalletSchema,
} = require('../validators/wallet.validator');

const router = express.Router();

router.use(protect);

// ── Customer routes ───────────────────────────────────────────────────────────

router.get('/', walletController.getMyWallet);

router.get(
  '/transactions',
  validate(walletTransactionsQuerySchema, 'query'),
  walletController.getMyTransactions
);

router.post(
  '/topup',
  idempotency(),
  validate(topupSchema),
  walletController.createTopupIntent
);

// ── Admin routes ──────────────────────────────────────────────────────────────

router.get(
  '/admin/:userId',
  authorize('admin', 'super-admin'),
  walletController.adminGetUserWallet
);

router.post(
  '/admin/:userId/adjust',
  authorize('admin', 'super-admin'),
  validate(adminAdjustWalletSchema),
  auditLog('ADMIN_WALLET_ADJUST'),
  walletController.adminAdjustWallet
);

router.patch(
  '/admin/:userId/freeze',
  authorize('admin', 'super-admin'),
  validate(freezeWalletSchema),
  auditLog('ADMIN_WALLET_FREEZE'),
  walletController.adminSetWalletFreeze
);

module.exports = router;
