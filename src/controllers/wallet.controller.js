'use strict';

/**
 * controllers/wallet.controller.js — Store Credit / Wallet Endpoints
 * =====================================================================
 */

const mongoose       = require('mongoose');
const User           = require('../models/User');
const walletService  = require('../services/wallet.service');
const paymentService = require('../services/payment.service');
const asyncHandler   = require('../utils/asyncHandler');
const AppError       = require('../utils/AppError');
const { successResponse, paginatedResponse } = require('../utils/response');
const { buildPaginationMeta } = require('../utils/pagination');
const { WALLET_TX_TYPE, WALLET_TX_SOURCE } = require('../utils/enums');

/**
 * GET /api/v1/wallet
 * Retrieve (or lazily initialize) the authenticated user's wallet.
 */
exports.getMyWallet = asyncHandler(async (req, res) => {
  const wallet = await walletService.getOrCreateWallet(req.user._id);
  successResponse(res, { wallet });
});

/**
 * GET /api/v1/wallet/transactions
 * List paginated ledger entries for the authenticated user's wallet.
 */
exports.getMyTransactions = asyncHandler(async (req, res) => {
  const { page, limit, type, source } = req.query;

  const result = await walletService.getTransactions(req.user._id, {
    page,
    limit,
    type,
    source,
  });

  paginatedResponse(
    res,
    result.transactions,
    buildPaginationMeta(result.total, result.page, result.limit)
  );
});

/**
 * POST /api/v1/wallet/topup
 * Initialize a Stripe PaymentIntent to top up the user's wallet.
 * Credited via Stripe webhook (`payment_intent.succeeded` with purpose='wallet_topup').
 */
exports.createTopupIntent = asyncHandler(async (req, res) => {
  const { amount } = req.body;

  const wallet = await walletService.getOrCreateWallet(req.user._id);
  if (wallet.isFrozen) {
    throw new AppError('Wallet is frozen and cannot accept top-ups.', 403);
  }

  const { clientSecret, paymentIntentId } = await paymentService.createPaymentIntent(
    amount,
    wallet.currency || 'usd',
    {
      purpose:        'wallet_topup',
      userId:         req.user._id.toString(),
      walletId:       wallet._id.toString(),
      email_address:  req.user.email,
      idempotencyKey: `pi_topup_${req.user._id}_${Date.now()}`,
    }
  );

  successResponse(
    res,
    {
      clientSecret,
      paymentIntentId,
      amount,
      currency: wallet.currency || 'usd',
    },
    'Wallet top-up payment intent created.'
  );
});

// ── Admin endpoints ───────────────────────────────────────────────────────────

/**
 * GET /api/v1/wallet/admin/:userId
 * Inspect any user's wallet and recent transactions.
 */
exports.adminGetUserWallet = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) {
    throw new AppError('Invalid user ID.', 400);
  }

  const userExists = await User.exists({ _id: userId });
  if (!userExists) {
    throw new AppError('User not found.', 404);
  }

  const [wallet, ledger] = await Promise.all([
    walletService.getOrCreateWallet(userId),
    walletService.getTransactions(userId, { page: 1, limit: 20 }),
  ]);

  successResponse(res, { wallet, transactions: ledger.transactions });
});

/**
 * POST /api/v1/wallet/admin/:userId/adjust
 * Manually credit or debit a user's wallet with an audit trail.
 */
exports.adminAdjustWallet = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) {
    throw new AppError('Invalid user ID.', 400);
  }

  const userExists = await User.exists({ _id: userId });
  if (!userExists) {
    throw new AppError('User not found.', 404);
  }

  const { type, amount, description, fundingAccount } = req.body;
  if (type === WALLET_TX_TYPE.CREDIT) {
    const storeAccountService = require('../services/storeAccount.service');
    await storeAccountService.fundAdminIssuance({
      fundingAccount: fundingAccount || 'main',
      amount,
      source: 'wallet_admin_credit',
      referenceId: userId,
      description: description || `Admin wallet credit for user ${userId}`,
      performedBy: req.user._id,
    });
  }

  const payload = {
    userId,
    amount,
    source:      WALLET_TX_SOURCE.ADMIN_ADJUSTMENT,
    description,
    performedBy: req.user._id,
  };

  const result =
    type === WALLET_TX_TYPE.CREDIT
      ? await walletService.creditWallet(payload)
      : await walletService.debitWallet(payload);

  successResponse(
    res,
    { wallet: result.wallet, transaction: result.transaction },
    `Wallet ${type}ed by $${Number(amount).toFixed(2)}.`
  );
});

/**
 * PATCH /api/v1/wallet/admin/:userId/freeze
 * Freeze or unfreeze a user's wallet.
 */
exports.adminSetWalletFreeze = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) {
    throw new AppError('Invalid user ID.', 400);
  }

  const userExists = await User.exists({ _id: userId });
  if (!userExists) {
    throw new AppError('User not found.', 404);
  }

  const wallet = await walletService.setWalletFreeze(userId, req.body.isFrozen);
  successResponse(
    res,
    { wallet },
    wallet.isFrozen ? 'Wallet frozen.' : 'Wallet unfrozen.'
  );
});
