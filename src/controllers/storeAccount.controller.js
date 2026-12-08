'use strict';

const Joi = require('joi');
const StoreAccountTransaction = require('../models/StoreAccountTransaction');
const { STORE_ACCOUNT_KEYS } = require('../models/StoreAccount');
const storeAccountService = require('../services/storeAccount.service');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { successResponse, paginatedResponse } = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');

const depositSchema = Joi.object({
  amount: Joi.number().positive().precision(2).required(),
  description: Joi.string().trim().max(300).optional().allow(''),
});

const transferSchema = Joi.object({
  fromKey: Joi.string().valid(...STORE_ACCOUNT_KEYS).required(),
  toKey: Joi.string().valid(...STORE_ACCOUNT_KEYS).required(),
  amount: Joi.number().positive().precision(2).required(),
  description: Joi.string().trim().max(300).optional().allow(''),
});

exports.listAccounts = asyncHandler(async (req, res) => {
  const accounts = await storeAccountService.listAccounts();
  successResponse(res, {
    mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    accounts,
  });
});

exports.getAccountTransactions = asyncHandler(async (req, res) => {
  const { key } = req.params;
  if (!STORE_ACCOUNT_KEYS.includes(key)) {
    throw new AppError('Invalid store account key.', 400);
  }
  const { page, limit, skip } = getPaginationParams(req.query);
  const filter = { accountKey: key };

  const [transactions, total] = await Promise.all([
    StoreAccountTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('performedBy', 'name email')
      .lean(),
    StoreAccountTransaction.countDocuments(filter),
  ]);

  paginatedResponse(res, transactions, buildPaginationMeta(total, page, limit));
});

exports.deposit = asyncHandler(async (req, res) => {
  const { error, value } = depositSchema.validate(req.body);
  if (error) throw new AppError(error.details[0].message, 400);

  const result = await storeAccountService.depositToAccount({
    key: req.params.key,
    amount: value.amount,
    description: value.description,
    performedBy: req.user._id,
  });

  successResponse(res, result, `Deposited $${Number(value.amount).toFixed(2)} to ${req.params.key}.`);
});

exports.transfer = asyncHandler(async (req, res) => {
  const { error, value } = transferSchema.validate(req.body);
  if (error) throw new AppError(error.details[0].message, 400);

  const result = await storeAccountService.transferBetweenAccounts({
    fromKey: value.fromKey,
    toKey: value.toKey,
    amount: value.amount,
    description: value.description,
    performedBy: req.user._id,
  });

  successResponse(
    res,
    result,
    `Transferred $${Number(value.amount).toFixed(2)} from ${value.fromKey} to ${value.toKey}.`
  );
});
