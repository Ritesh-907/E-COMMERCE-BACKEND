'use strict';

/**
 * services/wallet.service.js — Store Credit / Wallet Business Logic
 * ====================================================================
 * Provides atomic, race-condition-safe balance mutations and an immutable
 * WalletTransaction ledger for top-ups, checkout payments, refunds, and
 * admin adjustments.
 */

const Wallet            = require('../models/Wallet');
const WalletTransaction = require('../models/WalletTransaction');
const AppError          = require('../utils/AppError');
const logger            = require('../utils/logger');
const {
  WALLET_TX_TYPE,
  WALLET_TX_SOURCE,
  NOTIFICATION_TYPE,
} = require('../utils/enums');

const getNotificationService = () => require('./notification.service');

const round2 = (n) => Math.round(Number(n) * 100) / 100;

/**
 * Fetch or lazily create a wallet for the given user.
 *
 * @param  {string|ObjectId} userId
 * @param  {import('mongoose').ClientSession|null} [session=null]
 * @returns {Promise<WalletDocument>}
 */
async function getOrCreateWallet(userId, session = null) {
  const opts = { upsert: true, new: true, setDefaultsOnInsert: true };
  if (session) opts.session = session;

  return Wallet.findOneAndUpdate(
    { user: userId },
    {
      $setOnInsert: {
        user:     userId,
        balance:  0,
        currency: 'usd',
        isFrozen: false,
      },
    },
    opts
  );
}

/**
 * Credit (add funds to) a user's wallet and create an immutable ledger entry.
 *
 * @param  {{
 *   userId:       string|ObjectId,
 *   amount:       number,
 *   source:       string,
 *   description?: string,
 *   referenceId?: string|null,
 *   performedBy?: string|ObjectId|null,
 *   session?:     import('mongoose').ClientSession|null
 * }} params
 * @returns {Promise<{ wallet: object, transaction: object, duplicate?: boolean }>}
 */
async function creditWallet({
  userId,
  amount,
  source,
  description = '',
  referenceId = null,
  performedBy = null,
  session     = null,
}) {
  const roundedAmount = round2(amount);
  if (!Number.isFinite(roundedAmount) || roundedAmount < 0.01) {
    throw new AppError('Credit amount must be at least 0.01.', 400);
  }

  // Idempotency guard for Stripe top-up webhooks / retries
  if (referenceId && source === WALLET_TX_SOURCE.TOPUP) {
    const existingQuery = WalletTransaction.findOne({ referenceId, source });
    if (session) existingQuery.session(session);
    const existingTx = await existingQuery;
    if (existingTx) {
      const wallet = await getOrCreateWallet(userId, session);
      return { wallet, transaction: existingTx, duplicate: true };
    }
  }

  const wallet = await getOrCreateWallet(userId, session);
  if (wallet.isFrozen && source === WALLET_TX_SOURCE.TOPUP) {
    throw new AppError('Wallet is frozen and cannot accept top-ups.', 403);
  }

  const updateOpts = { new: true };
  if (session) updateOpts.session = session;

  const updatedWallet = await Wallet.findOneAndUpdate(
    { _id: wallet._id },
    {
      $inc: { balance: roundedAmount },
      $set: { lastTransactionAt: new Date() },
    },
    updateOpts
  );

  const cleanBalance = round2(updatedWallet.balance);
  if (cleanBalance !== updatedWallet.balance) {
    updatedWallet.balance = cleanBalance;
    await updatedWallet.save(session ? { session } : undefined);
  }

  const txPayload = {
    wallet:       updatedWallet._id,
    user:         userId,
    type:         WALLET_TX_TYPE.CREDIT,
    amount:       roundedAmount,
    balanceAfter: cleanBalance,
    source,
    description,
    referenceId,
    performedBy,
  };

  const [transaction] = await WalletTransaction.create(
    [txPayload],
    session ? { session } : undefined
  );

  logger.info('Wallet credited', {
    userId,
    amount:       roundedAmount,
    balanceAfter: cleanBalance,
    source,
    referenceId,
  });

  // Notify user asynchronously (skip if inside uncommitted session? Safe as fire-and-forget)
  setImmediate(() => {
    getNotificationService()
      .createNotification({
        userId,
        type:     NOTIFICATION_TYPE.SYSTEM,
        title:    'Wallet Credited',
        message:  `$${roundedAmount.toFixed(2)} was added to your wallet. New balance: $${cleanBalance.toFixed(2)}.`,
        link:     '/wallet',
        metadata: { amount: roundedAmount, balanceAfter: cleanBalance, source, referenceId },
      })
      .catch(() => {});
  });

  return { wallet: updatedWallet, transaction };
}

/**
 * Atomically debit (deduct funds from) a user's wallet.
 * Uses a conditional query (`balance >= amount` and `isFrozen: false`) so
 * concurrent checkout requests can never overdraft the wallet.
 *
 * @param  {{
 *   userId:       string|ObjectId,
 *   amount:       number,
 *   source:       string,
 *   description?: string,
 *   referenceId?: string|null,
 *   performedBy?: string|ObjectId|null,
 *   session?:     import('mongoose').ClientSession|null
 * }} params
 * @returns {Promise<{ wallet: object, transaction: object }>}
 */
async function debitWallet({
  userId,
  amount,
  source,
  description = '',
  referenceId = null,
  performedBy = null,
  session     = null,
}) {
  const roundedAmount = round2(amount);
  if (!Number.isFinite(roundedAmount) || roundedAmount < 0.01) {
    throw new AppError('Debit amount must be at least 0.01.', 400);
  }

  const existing = await getOrCreateWallet(userId, session);

  const updateOpts = { new: true };
  if (session) updateOpts.session = session;

  const updatedWallet = await Wallet.findOneAndUpdate(
    {
      _id:      existing._id,
      isFrozen: false,
      balance:  { $gte: roundedAmount },
    },
    {
      $inc: { balance: -roundedAmount },
      $set: { lastTransactionAt: new Date() },
    },
    updateOpts
  );

  if (!updatedWallet) {
    const fresh = await getOrCreateWallet(userId, session);
    if (fresh.isFrozen) {
      throw new AppError('Your wallet is currently frozen.', 403);
    }
    throw new AppError(
      `Insufficient wallet balance. Available: $${round2(fresh.balance).toFixed(2)}, required: $${roundedAmount.toFixed(2)}.`,
      400
    );
  }

  const cleanBalance = Math.max(0, round2(updatedWallet.balance));
  if (cleanBalance !== updatedWallet.balance) {
    updatedWallet.balance = cleanBalance;
    await updatedWallet.save(session ? { session } : undefined);
  }

  const [transaction] = await WalletTransaction.create(
    [
      {
        wallet:       updatedWallet._id,
        user:         userId,
        type:         WALLET_TX_TYPE.DEBIT,
        amount:       roundedAmount,
        balanceAfter: cleanBalance,
        source,
        description,
        referenceId,
        performedBy,
      },
    ],
    session ? { session } : undefined
  );

  logger.info('Wallet debited', {
    userId,
    amount:       roundedAmount,
    balanceAfter: cleanBalance,
    source,
    referenceId,
  });

  return { wallet: updatedWallet, transaction };
}

/**
 * Get paginated wallet transaction history for a user.
 *
 * @param  {string|ObjectId} userId
 * @param  {{ page?: number, limit?: number, type?: string, source?: string }} [options]
 */
async function getTransactions(userId, { page = 1, limit = 20, type, source } = {}) {
  const safePage  = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip      = (safePage - 1) * safeLimit;

  const filter = { user: userId };
  if (type)   filter.type   = type;
  if (source) filter.source = source;

  const [transactions, total] = await Promise.all([
    WalletTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    WalletTransaction.countDocuments(filter),
  ]);

  return {
    transactions,
    total,
    page:       safePage,
    limit:      safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

/**
 * Freeze or unfreeze a user's wallet (admin action).
 *
 * @param  {string|ObjectId} userId
 * @param  {boolean} isFrozen
 * @returns {Promise<WalletDocument>}
 */
async function setWalletFreeze(userId, isFrozen) {
  await getOrCreateWallet(userId);
  return Wallet.findOneAndUpdate(
    { user: userId },
    { $set: { isFrozen: Boolean(isFrozen) } },
    { new: true }
  );
}

module.exports = {
  getOrCreateWallet,
  creditWallet,
  debitWallet,
  getTransactions,
  setWalletFreeze,
};
