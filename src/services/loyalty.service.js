'use strict';

/**
 * services/loyalty.service.js — Customer Loyalty Points & Tier Rewards
 * =====================================================================
 * Conversion rules:
 *   - Earn   : 1 point per $1 spent (itemsPrice) upon order delivery
 *   - Redeem : 100 points = $1.00 store credit in Wallet
 */

const LoyaltyAccount     = require('../models/LoyaltyAccount');
const LoyaltyTransaction = require('../models/LoyaltyTransaction');
const walletService      = require('./wallet.service');
const notificationService = require('./notification.service');
const AppError           = require('../utils/AppError');
const { WALLET_TX_SOURCE, NOTIFICATION_TYPE } = require('../utils/enums');

const POINTS_PER_DOLLAR        = 1;
const POINTS_PER_REDEEM_DOLLAR = 100;

async function getOrCreateAccount(userId) {
  return LoyaltyAccount.findOneAndUpdate(
    { user: userId },
    { $setOnInsert: { user: userId, pointsBalance: 0, lifetimePoints: 0, tier: 'bronze' } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

async function awardPointsForOrder(order) {
  const points = Math.floor(Number(order.itemsPrice || 0) * POINTS_PER_DOLLAR);
  if (points <= 0) return null;

  const refId = order._id.toString();
  const alreadyAwarded = await LoyaltyTransaction.exists({
    referenceId: refId,
    type:        'earn',
  });
  if (alreadyAwarded) return null;

  const account = await getOrCreateAccount(order.user);
  const newLifetime = account.lifetimePoints + points;
  const newTier     = LoyaltyAccount.computeTier(newLifetime);

  const updated = await LoyaltyAccount.findOneAndUpdate(
    { _id: account._id },
    {
      $inc: { pointsBalance: points, lifetimePoints: points },
      $set: { tier: newTier },
    },
    { new: true }
  );

  const tx = await LoyaltyTransaction.create({
    account:      updated._id,
    user:         order.user,
    type:         'earn',
    points,
    balanceAfter: updated.pointsBalance,
    description:  `Earned ${points} pts for delivered order #${order.orderNumber}`,
    referenceId:  refId,
  });

  notificationService
    .createNotification({
      userId:   order.user,
      type:     NOTIFICATION_TYPE.PROMO,
      title:    `+${points} Loyalty Points Earned!`,
      message:  `You earned ${points} points from order #${order.orderNumber}. Tier: ${updated.tier.toUpperCase()}.`,
      link:     '/loyalty',
      metadata: { orderId: order._id, points, tier: updated.tier },
    })
    .catch(() => {});

  return { account: updated, transaction: tx };
}

async function clawbackPointsForRefund(userId, refundAmountDollars, referenceId) {
  const pointsToDeduct = Math.floor(Number(refundAmountDollars || 0) * POINTS_PER_DOLLAR);
  if (pointsToDeduct <= 0) return null;

  const account = await getOrCreateAccount(userId);
  const actualDeduct = Math.min(account.pointsBalance, pointsToDeduct);
  if (actualDeduct <= 0) return null;

  const updated = await LoyaltyAccount.findOneAndUpdate(
    { _id: account._id, pointsBalance: { $gte: actualDeduct } },
    { $inc: { pointsBalance: -actualDeduct } },
    { new: true }
  );

  if (!updated) return null;

  const tx = await LoyaltyTransaction.create({
    account:      updated._id,
    user:         userId,
    type:         'clawback',
    points:       actualDeduct,
    balanceAfter: updated.pointsBalance,
    description:  `Deducted ${actualDeduct} pts for refunded return`,
    referenceId:  referenceId ? referenceId.toString() : null,
  });

  return { account: updated, transaction: tx };
}

async function awardBonusPoints(userId, points, description = 'Admin loyalty bonus') {
  const cleanPoints = Math.floor(Number(points));
  if (!Number.isFinite(cleanPoints) || cleanPoints < 1) {
    throw new AppError('Points must be at least 1.', 400);
  }

  const account = await getOrCreateAccount(userId);
  const newTier = LoyaltyAccount.computeTier(account.lifetimePoints + cleanPoints);

  const updated = await LoyaltyAccount.findOneAndUpdate(
    { _id: account._id },
    {
      $inc: { pointsBalance: cleanPoints, lifetimePoints: cleanPoints },
      $set: { tier: newTier },
    },
    { new: true }
  );

  const tx = await LoyaltyTransaction.create({
    account:      updated._id,
    user:         userId,
    type:         'adjust',
    points:       cleanPoints,
    balanceAfter: updated.pointsBalance,
    description,
  });

  return { account: updated, transaction: tx };
}

async function redeemPointsToWallet(userId, points) {
  const cleanPoints = Math.floor(Number(points));
  if (!Number.isFinite(cleanPoints) || cleanPoints < POINTS_PER_REDEEM_DOLLAR) {
    throw new AppError(
      `Minimum redemption is ${POINTS_PER_REDEEM_DOLLAR} points ($1.00).`,
      400
    );
  }

  const creditDollars = Math.round((cleanPoints / POINTS_PER_REDEEM_DOLLAR) * 100) / 100;
  const account       = await getOrCreateAccount(userId);

  const updated = await LoyaltyAccount.findOneAndUpdate(
    { _id: account._id, pointsBalance: { $gte: cleanPoints } },
    { $inc: { pointsBalance: -cleanPoints } },
    { new: true }
  );

  if (!updated) {
    throw new AppError(
      `Insufficient loyalty points. Available: ${account.pointsBalance} pts.`,
      400
    );
  }

  const tx = await LoyaltyTransaction.create({
    account:      updated._id,
    user:         userId,
    type:         'redeem',
    points:       cleanPoints,
    balanceAfter: updated.pointsBalance,
    description:  `Redeemed ${cleanPoints} pts for $${creditDollars.toFixed(2)} store credit`,
  });

  const walletResult = await walletService.creditWallet({
    userId,
    amount:      creditDollars,
    source:      WALLET_TX_SOURCE.LOYALTY_REDEEM,
    description: `Loyalty points redemption (${cleanPoints} pts)`,
    referenceId: tx._id.toString(),
  });

  return {
    account:       updated,
    transaction:   tx,
    creditDollars,
    wallet:        walletResult.wallet,
  };
}

async function getTransactions(userId, { page = 1, limit = 20 } = {}) {
  const safePage  = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip      = (safePage - 1) * safeLimit;

  const [transactions, total] = await Promise.all([
    LoyaltyTransaction.find({ user: userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    LoyaltyTransaction.countDocuments({ user: userId }),
  ]);

  return {
    transactions,
    total,
    page:       safePage,
    limit:      safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

module.exports = {
  POINTS_PER_DOLLAR,
  POINTS_PER_REDEEM_DOLLAR,
  getOrCreateAccount,
  awardPointsForOrder,
  clawbackPointsForRefund,
  awardBonusPoints,
  redeemPointsToWallet,
  getTransactions,
};
