'use strict';

/**
 * routes/giftCard.routes.js — Gift Card Routes
 * ==============================================
 * Base path (mounted in index.js): /api/v1/gift-cards
 */

const express = require('express');

const giftCardController = require('../controllers/giftCard.controller');
const { protect }        = require('../middleware/auth.middleware');
const { authorize }      = require('../middleware/authorize.middleware');
const { validate }       = require('../middleware/validate.middleware');
const { auditLog }       = require('../middleware/audit.middleware');
const {
  purchaseGiftCardSchema,
  adminCreateGiftCardSchema,
  redeemGiftCardSchema,
} = require('../validators/promotions.validator');

const router = express.Router();

router.use(protect);

router.get('/my', giftCardController.getMyGiftCards);
router.get('/balance/:code', giftCardController.checkBalance);

router.post(
  '/purchase',
  validate(purchaseGiftCardSchema),
  giftCardController.purchaseGiftCard
);

router.post(
  '/redeem-to-wallet',
  validate(redeemGiftCardSchema),
  giftCardController.redeemToWallet
);

router
  .route('/admin')
  .get(authorize('admin', 'super-admin'), giftCardController.adminListGiftCards)
  .post(
    authorize('admin', 'super-admin'),
    validate(adminCreateGiftCardSchema),
    auditLog('ADMIN_CREATE_GIFT_CARD'),
    giftCardController.adminCreateGiftCard
  );

router.patch(
  '/admin/:id/deactivate',
  authorize('admin', 'super-admin'),
  giftCardController.adminDeactivateGiftCard
);

module.exports = router;
