'use strict';

/**
 * routes/loyalty.routes.js — Loyalty Rewards Routes
 * ===================================================
 * Base path (mounted in index.js): /api/v1/loyalty
 */

const express = require('express');

const loyaltyController = require('../controllers/loyalty.controller');
const { protect }       = require('../middleware/auth.middleware');
const { authorize }     = require('../middleware/authorize.middleware');
const { validate }      = require('../middleware/validate.middleware');
const {
  redeemPointsSchema,
  awardPointsSchema,
} = require('../validators/promotions.validator');

const router = express.Router();

router.use(protect);

router.get('/', loyaltyController.getMyLoyaltyAccount);
router.get('/transactions', loyaltyController.getMyLoyaltyTransactions);
router.post('/redeem', validate(redeemPointsSchema), loyaltyController.redeemPoints);

router.post(
  '/admin/:userId/award',
  authorize('admin', 'super-admin'),
  validate(awardPointsSchema),
  loyaltyController.adminAwardPoints
);

module.exports = router;
