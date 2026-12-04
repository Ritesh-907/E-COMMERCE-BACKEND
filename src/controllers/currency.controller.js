'use strict';

/**
 * controllers/currency.controller.js — Multi-Currency Handlers
 * ===============================================================
 */

const Joi             = require('joi');
const currencyService = require('../services/currency.service');
const asyncHandler    = require('../utils/asyncHandler');
const AppError        = require('../utils/AppError');
const { successResponse } = require('../utils/response');

const upsertCurrencySchema = Joi.object({
  name:     Joi.string().trim().max(60).optional(),
  symbol:   Joi.string().trim().max(8).optional(),
  rate:     Joi.number().positive().required(),
  isActive: Joi.boolean().optional().default(true),
});

exports.listCurrencies = asyncHandler(async (req, res) => {
  const currencies = await currencyService.listCurrencies();
  successResponse(res, { baseCurrency: 'USD', currencies });
});

exports.convertCurrency = asyncHandler(async (req, res) => {
  const amount = Number(req.query.amount);
  const from   = req.query.from || 'USD';
  const to     = req.query.to   || 'USD';

  if (!Number.isFinite(amount) || amount < 0) {
    throw new AppError('Valid non-negative `amount` query param is required.', 400);
  }

  const conversion = await currencyService.convertAmount(amount, from, to);
  successResponse(res, { conversion });
});

exports.adminUpsertCurrency = asyncHandler(async (req, res) => {
  const { error, value } = upsertCurrencySchema.validate(req.body);
  if (error) {
    throw new AppError(error.details[0].message, 400);
  }

  const currency = await currencyService.upsertCurrencyRate(req.params.code, value);
  successResponse(res, { currency }, `Currency ${currency.code} rate updated.`);
});

exports.adminSyncCurrencies = asyncHandler(async (req, res) => {
  const codes = Array.isArray(req.body?.codes) ? req.body.codes : null;
  const overwriteManual =
    req.body?.overwriteManual === true || req.query.overwriteManual === 'true';

  const result = await currencyService.syncLiveRates({ codes, overwriteManual });
  successResponse(res, result, `Synced ${result.syncedCount} currency rates from ${result.provider}.`);
});
