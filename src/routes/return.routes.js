'use strict';

/**
 * routes/return.routes.js — Return & Refund Endpoints
 * ====================================================
 * Mounted at: /api/v1/returns
 */

const express = require('express');
const returnController = require('../controllers/return.controller');
const { protect } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/authorize.middleware');
const { paymentLimiter } = require('../config/rateLimit');

const router = express.Router();

router.use(protect);

// GET /api/v1/returns — list returns (admin sees all, customer sees own)
router.get('/', returnController.getReturns);

// GET /api/v1/returns/:id — single return detail
router.get('/:id', returnController.getReturnById);

// PATCH /api/v1/returns/:id/status — admin updates RMA status
router.patch(
  '/:id/status',
  authorize('admin', 'super-admin'),
  returnController.updateReturnStatus
);

// POST /api/v1/returns/:id/refund — admin triggers refund & stock restoration
router.post(
  '/:id/refund',
  authorize('admin', 'super-admin'),
  paymentLimiter,
  returnController.processRefund
);

module.exports = router;
