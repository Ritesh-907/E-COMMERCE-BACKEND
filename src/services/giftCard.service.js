'use strict';

/**
 * services/giftCard.service.js — Gift Card Issuance & Redemption
 * =================================================================
 */

const GiftCard      = require('../models/GiftCard');
const walletService = require('./wallet.service');
const AppError      = require('../utils/AppError');
const { WALLET_TX_SOURCE } = require('../utils/enums');

const round2 = (n) => Math.round(Number(n) * 100) / 100;

async function validateGiftCard(code) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) {
    throw new AppError('Gift card code is required.', 400);
  }

  const card = await GiftCard.findOne({ code: cleanCode });
  if (!card || !card.isActive) {
    throw new AppError('Gift card not found or inactive.', 404);
  }

  if (card.expiresAt && card.expiresAt < new Date()) {
    throw new AppError('This gift card has expired.', 400);
  }

  if (card.balance <= 0) {
    throw new AppError('This gift card has zero remaining balance.', 400);
  }

  return card;
}

async function redeemGiftCardToWallet(code, userId) {
  const card = await validateGiftCard(code);

  // Atomically drain balance so concurrent calls cannot double-redeem
  const drained = await GiftCard.findOneAndUpdate(
    {
      _id:      card._id,
      isActive: true,
      balance:  { $gt: 0 },
    },
    {
      $set: { balance: 0 },
      $push: {
        redemptions: {
          user:       userId,
          amount:     card.balance,
          redeemedAt: new Date(),
        },
      },
    },
    { new: false } // returns pre-update balance
  );

  if (!drained || drained.balance <= 0) {
    throw new AppError('Gift card was already redeemed.', 409);
  }

  const amount = round2(drained.balance);
  const walletResult = await walletService.creditWallet({
    userId,
    amount,
    source:      WALLET_TX_SOURCE.GIFT_CARD,
    description: `Gift card ${drained.code} redeemed to store credit`,
    referenceId: drained._id.toString(),
  });

  return {
    code:          drained.code,
    redeemedAmount: amount,
    wallet:        walletResult.wallet,
    transaction:   walletResult.transaction,
  };
}

async function applyGiftCardToOrder({ code, userId, orderId, maxAmount, session = null }) {
  const card    = await validateGiftCard(code);
  const toApply = round2(Math.min(card.balance, Math.max(0, maxAmount)));

  if (toApply <= 0) {
    return { appliedAmount: 0, code: card.code };
  }

  const opts = { new: true };
  if (session) opts.session = session;

  const updated = await GiftCard.findOneAndUpdate(
    {
      _id:      card._id,
      isActive: true,
      balance:  { $gte: toApply },
    },
    {
      $inc: { balance: -toApply },
      $push: {
        redemptions: {
          user:       userId,
          order:      orderId,
          amount:     toApply,
          redeemedAt: new Date(),
        },
      },
    },
    opts
  );

  if (!updated) {
    throw new AppError('Gift card balance changed during checkout. Please retry.', 409);
  }

  const cleanBal = Math.max(0, round2(updated.balance));
  if (cleanBal !== updated.balance) {
    updated.balance = cleanBal;
    await updated.save(session ? { session } : undefined);
  }

  return {
    code:             updated.code,
    appliedAmount:    toApply,
    remainingBalance: cleanBal,
  };
}

async function purchaseGiftCard({
  userId,
  amount,
  recipientEmail = '',
  message = '',
  expiresAt = null,
}) {
  const rounded = round2(amount);
  if (!Number.isFinite(rounded) || rounded < 5 || rounded > 1000) {
    throw new AppError('Gift card amount must be between $5.00 and $1,000.00.', 400);
  }

  await walletService.debitWallet({
    userId,
    amount:      rounded,
    source:      WALLET_TX_SOURCE.ORDER_PAYMENT,
    description: `Purchased $${rounded.toFixed(2)} gift card`,
  });

  const card = await GiftCard.create({
    initialBalance: rounded,
    balance:        rounded,
    purchasedBy:    userId,
    recipientEmail,
    message,
    expiresAt,
  });

  return card;
}

module.exports = {
  validateGiftCard,
  redeemGiftCardToWallet,
  applyGiftCardToOrder,
  purchaseGiftCard,
};
