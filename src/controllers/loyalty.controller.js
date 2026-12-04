'use strict';

/**
 * controllers/loyalty.controller.js — Loyalty Rewards Handlers
 * ===============================================================
 */

const mongoose       = require('mongoose');
const loyaltyService = require('../services/loyalty.service');
const asyncHandler   = require('../utils/asyncHandler');
const AppError       = require('../utils/AppError');
const { successResponse, paginatedResponse } = require('../utils/response');
const { buildPaginationMeta } = require('../utils/pagination');

exports.getMyLoyaltyAccount = asyncHandler(async (req, res) => {
  const account = await loyaltyService.getOrCreateAccount(req.user._id);
  successResponse(res, {
    account,
    rates: {
      pointsPerDollarEarned:  loyaltyService.POINTS_PER_DOLLAR,
      pointsPerDollarRedeem:  loyaltyService.POINTS_PER_REDEEM_DOLLAR,
    },
  });
});

exports.getMyLoyaltyTransactions = asyncHandler(async (req, res) => {
  const result = await loyaltyService.getTransactions(req.user._id, req.query);
  paginatedResponse(
    res,
    result.transactions,
    buildPaginationMeta(result.total, result.page, result.limit)
  );
});

exports.redeemPoints = asyncHandler(async (req, res) => {
  const result = await loyaltyService.redeemPointsToWallet(
    req.user._id,
    req.body.points
  );
  successResponse(
    res,
    result,
    `Redeemed ${req.body.points} points for $${result.creditDollars.toFixed(2)} wallet credit.`
  );
});

exports.adminAwardPoints = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId)) {
    throw new AppError('Invalid user ID.', 400);
  }
  const result = await loyaltyService.awardBonusPoints(
    req.params.userId,
    req.body.points,
    req.body.description
  );
  successResponse(res, result, 'Loyalty points awarded.');
});
