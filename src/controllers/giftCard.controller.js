'use strict';

/**
 * controllers/giftCard.controller.js — Gift Card Handlers
 * ==========================================================
 */

const GiftCard            = require('../models/GiftCard');
const User                = require('../models/User');
const giftCardService     = require('../services/giftCard.service');
const storeAccountService = require('../services/storeAccount.service');
const notificationService = require('../services/notification.service');
const { NOTIFICATION_TYPE } = require('../utils/enums');
const asyncHandler    = require('../utils/asyncHandler');
const AppError        = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');

exports.checkBalance = asyncHandler(async (req, res) => {
  const card = await giftCardService.validateGiftCard(req.params.code);
  successResponse(res, {
    code:      card.code,
    balance:   card.balance,
    currency:  card.currency,
    expiresAt: card.expiresAt,
  });
});

exports.purchaseGiftCard = asyncHandler(async (req, res) => {
  const card = await giftCardService.purchaseGiftCard({
    userId:         req.user._id,
    amount:         req.body.amount,
    recipientEmail: req.body.recipientEmail,
    message:        req.body.message,
    expiresAt:      req.body.expiresAt,
  });

  createdResponse(res, { giftCard: card }, 'Gift card purchased successfully.');
});

exports.redeemToWallet = asyncHandler(async (req, res) => {
  const result = await giftCardService.redeemGiftCardToWallet(
    req.body.code,
    req.user._id
  );
  successResponse(
    res,
    result,
    `Redeemed $${result.redeemedAmount.toFixed(2)} to your wallet.`
  );
});

exports.getMyGiftCards = asyncHandler(async (req, res) => {
  const cards = await GiftCard.find({
    $or: [
      { purchasedBy: req.user._id },
      { recipientEmail: req.user.email },
      { 'redemptions.user': req.user._id },
    ],
  })
    .sort({ createdAt: -1 })
    .lean();

  successResponse(res, { giftCards: cards, count: cards.length });
});

exports.adminCreateGiftCard = asyncHandler(async (req, res) => {
  const { amount, code, recipientEmail, message, expiresAt, fundingAccount } = req.body;

  await storeAccountService.fundAdminIssuance({
    fundingAccount: fundingAccount || 'main',
    amount,
    source: 'gift_card_issue',
    description: `Gift card issued${recipientEmail ? ` for ${recipientEmail}` : ''}`,
    performedBy: req.user._id,
  });

  const card = await GiftCard.create({
    code:           code || undefined,
    initialBalance: amount,
    balance:        amount,
    recipientEmail: recipientEmail || '',
    message:        message || '',
    expiresAt:      expiresAt || null,
  });

  if (card.recipientEmail) {
    const recipient = await User.findOne({ email: card.recipientEmail })
      .select('_id')
      .lean();
    if (recipient) {
      notificationService
        .createNotification({
          userId:   recipient._id,
          type:     NOTIFICATION_TYPE.PROMO,
          title:    'You received a gift card!',
          message:  `An admin issued you a $${Number(card.initialBalance).toFixed(2)} gift card. Code: ${card.code}`,
          link:     '/gift-cards',
          metadata: { giftCardId: card._id, code: card.code, amount: card.initialBalance },
        })
        .catch(() => {});
    }
  }

  createdResponse(res, { giftCard: card }, 'Gift card created.');
});

exports.adminListGiftCards = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const [cards, total] = await Promise.all([
    GiftCard.find().sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    GiftCard.countDocuments(),
  ]);
  paginatedResponse(res, cards, buildPaginationMeta(total, page, limit));
});

exports.adminDeactivateGiftCard = asyncHandler(async (req, res) => {
  const card = await GiftCard.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: false } },
    { new: true }
  );
  if (!card) throw new AppError('Gift card not found.', 404);
  successResponse(res, { giftCard: card }, 'Gift card deactivated.');
});
