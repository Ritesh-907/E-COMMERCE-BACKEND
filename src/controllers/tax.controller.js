'use strict';

/**
 * controllers/tax.controller.js — Regional Tax Rule Handlers
 * ============================================================
 */

const Joi          = require('joi');
const mongoose     = require('mongoose');
const TaxRule      = require('../models/TaxRule');
const taxService   = require('../services/tax.service');
const asyncHandler = require('../utils/asyncHandler');
const AppError     = require('../utils/AppError');
const { successResponse, createdResponse } = require('../utils/response');

const createTaxRuleSchema = Joi.object({
  country:  Joi.string().trim().uppercase().min(2).max(100).required(),
  state:    Joi.string().trim().uppercase().max(100).optional().allow(null, ''),
  name:     Joi.string().trim().min(2).max(100).required(),
  rate:     Joi.number().min(0).max(0.5).required(),
  isActive: Joi.boolean().optional().default(true),
});

const updateTaxRuleSchema = createTaxRuleSchema
  .fork(['country', 'name', 'rate'], (s) => s.optional())
  .min(1);

exports.previewTax = asyncHandler(async (req, res) => {
  const { itemsPrice, shippingAddress = {} } = req.body;
  if (itemsPrice === undefined || Number(itemsPrice) < 0) {
    throw new AppError('Valid non-negative itemsPrice is required.', 400);
  }
  const result = await taxService.calculateRegionalTax(itemsPrice, shippingAddress);
  successResponse(res, { tax: result });
});

exports.listTaxRules = asyncHandler(async (req, res) => {
  const rules = await TaxRule.find().sort({ country: 1, state: 1 }).lean();
  successResponse(res, { taxRules: rules, count: rules.length });
});

exports.createTaxRule = asyncHandler(async (req, res) => {
  const { error, value } = createTaxRuleSchema.validate(req.body);
  if (error) throw new AppError(error.details[0].message, 400);

  const normalizedState = value.state ? value.state : null;
  const taxRule = await TaxRule.findOneAndUpdate(
    { country: value.country, state: normalizedState },
    {
      $set: {
        country:  value.country,
        state:    normalizedState,
        name:     value.name,
        rate:     value.rate,
        isActive: value.isActive,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  createdResponse(res, { taxRule }, 'Tax rule saved.');
});

exports.updateTaxRule = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid tax rule ID.', 400);
  }
  const { error, value } = updateTaxRuleSchema.validate(req.body);
  if (error) throw new AppError(error.details[0].message, 400);

  if (value.state === '') value.state = null;

  const taxRule = await TaxRule.findByIdAndUpdate(
    req.params.id,
    { $set: value },
    { new: true, runValidators: true }
  );
  if (!taxRule) throw new AppError('Tax rule not found.', 404);
  successResponse(res, { taxRule }, 'Tax rule updated.');
});

exports.deleteTaxRule = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid tax rule ID.', 400);
  }
  const deleted = await TaxRule.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError('Tax rule not found.', 404);
  successResponse(res, null, 'Tax rule deleted.');
});
