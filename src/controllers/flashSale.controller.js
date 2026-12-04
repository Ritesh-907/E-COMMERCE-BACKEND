'use strict';

/**
 * controllers/flashSale.controller.js — Scheduled Flash Sales Handlers
 * =======================================================================
 */

const mongoose         = require('mongoose');
const FlashSale        = require('../models/FlashSale');
const flashSaleService = require('../services/flashSale.service');
const asyncHandler     = require('../utils/asyncHandler');
const AppError         = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');

exports.getActiveFlashSales = asyncHandler(async (req, res) => {
  const sales = await flashSaleService.getActiveFlashSales();
  successResponse(res, { flashSales: sales, count: sales.length });
});

exports.listAllFlashSales = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const [sales, total] = await Promise.all([
    FlashSale.find()
      .sort({ startsAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('items.product', 'name slug price stock')
      .lean(),
    FlashSale.countDocuments(),
  ]);
  paginatedResponse(res, sales, buildPaginationMeta(total, page, limit));
});

exports.createFlashSale = asyncHandler(async (req, res) => {
  const flashSale = await FlashSale.create({
    ...req.body,
    createdBy: req.user._id,
  });
  await flashSaleService.invalidateFlashSaleCache();
  createdResponse(res, { flashSale }, 'Flash sale created.');
});

exports.updateFlashSale = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid flash sale ID.', 400);
  }
  const flashSale = await FlashSale.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!flashSale) throw new AppError('Flash sale not found.', 404);
  await flashSaleService.invalidateFlashSaleCache();
  successResponse(res, { flashSale }, 'Flash sale updated.');
});

exports.deleteFlashSale = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid flash sale ID.', 400);
  }
  const flashSale = await FlashSale.findByIdAndDelete(req.params.id);
  if (!flashSale) throw new AppError('Flash sale not found.', 404);
  await flashSaleService.invalidateFlashSaleCache();
  successResponse(res, null, 'Flash sale deleted.');
});
