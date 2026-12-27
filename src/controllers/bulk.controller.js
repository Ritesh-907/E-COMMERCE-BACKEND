'use strict';

/**
 * controllers/bulk.controller.js — Bulk Import / Export Controller
 * ==================================================================
 */

const bulkService  = require('../services/bulk.service');
const { addBulkJob } = require('../jobs/bulk.job');
const asyncHandler = require('../utils/asyncHandler');
const AppError     = require('../utils/AppError');
const { successResponse } = require('../utils/response');

exports.importProducts = asyncHandler(async (req, res) => {
  let rows;

  if (req.file && req.file.buffer) {
    const rawText = req.file.buffer.toString('utf8');
    const isJson  =
      req.file.mimetype === 'application/json' ||
      req.file.originalname.toLowerCase().endsWith('.json');

    if (isJson) {
      const parsed = JSON.parse(rawText);
      rows = Array.isArray(parsed) ? parsed : parsed.products;
    } else {
      rows = bulkService.parseCsv(rawText);
    }
  } else if (req.body.csv) {
    rows = bulkService.parseCsv(req.body.csv);
  } else if (Array.isArray(req.body.products)) {
    rows = req.body.products;
  } else {
    throw new AppError(
      'Provide a CSV/JSON file, `csv` string, or `products` array.',
      400
    );
  }

  if (req.query.async === 'true') {
    const job = await addBulkJob({
      action: 'importProducts',
      rows,
      userId: req.user._id.toString(),
    });
    if (job) {
      return res.status(202).json({
        status: 'success',
        message: 'Bulk product import queued.',
        data: { jobId: job.id, queue: 'bulk-queue' },
      });
    }
  }

  const summary = await bulkService.importProducts(rows, req.user);
  successResponse(res, summary, 'Bulk product import completed.');
});

exports.exportProducts = asyncHandler(async (req, res) => {
  const result = await bulkService.exportProducts(req.user, req.query);

  if (result.format === 'json') {
    return successResponse(res, { products: result.data, count: result.data.length });
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="products-export.csv"');
  return res.status(200).send(result.data);
});

exports.exportOrders = asyncHandler(async (req, res) => {
  const result = await bulkService.exportOrders(req.user, req.query);

  if (result.format === 'json') {
    return successResponse(res, { orders: result.data, count: result.data.length });
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="orders-export.csv"');
  return res.status(200).send(result.data);
});
