'use strict';

/**
 * routes/seller.routes.js — Multi-Vendor Marketplace Routes
 * ============================================================
 * Base path (mounted in index.js): /api/v1/sellers
 *
 * IMPORTANT: /me/* and /admin/* routes MUST precede /:idOrSlug.
 */

const express = require('express');

const sellerController = require('../controllers/seller.controller');
const { protect }      = require('../middleware/auth.middleware');
const { authorize }    = require('../middleware/authorize.middleware');
const { validate }     = require('../middleware/validate.middleware');
const { auditLog }     = require('../middleware/audit.middleware');
const {
  applySellerSchema,
  updateSellerProfileSchema,
  verifySellerSchema,
  updateSubOrderStatusSchema,
  requestPayoutSchema,
  processPayoutSchema,
} = require('../validators/seller.validator');

const router = express.Router();

// ── Public storefronts ────────────────────────────────────────────────────────

router.get('/', sellerController.listStorefronts);

// ── Protected seller onboarding & self-service ────────────────────────────────

router.post(
  '/apply',
  protect,
  validate(applySellerSchema),
  sellerController.applyAsSeller
);

router
  .route('/me/profile')
  .get(protect, sellerController.getMySellerProfile)
  .patch(
    protect,
    validate(updateSellerProfileSchema),
    sellerController.updateMySellerProfile
  );

router.get(
  '/me/orders',
  protect,
  authorize('seller', 'admin', 'super-admin'),
  sellerController.getMySubOrders
);

router.get(
  '/me/orders/:subOrderId',
  protect,
  authorize('seller', 'admin', 'super-admin'),
  sellerController.getMySubOrderById
);

router.patch(
  '/me/orders/:subOrderId/status',
  protect,
  authorize('seller', 'admin', 'super-admin'),
  validate(updateSubOrderStatusSchema),
  sellerController.updateMySubOrderStatus
);

router
  .route('/me/payouts')
  .get(
    protect,
    authorize('seller', 'admin', 'super-admin'),
    sellerController.getMyPayouts
  )
  .post(
    protect,
    authorize('seller', 'admin', 'super-admin'),
    validate(requestPayoutSchema),
    sellerController.requestPayout
  );

router.get(
  '/me/analytics',
  protect,
  authorize('seller', 'admin', 'super-admin'),
  sellerController.getMyAnalytics
);

// ── Admin marketplace management ──────────────────────────────────────────────

router.get(
  '/admin/all',
  protect,
  authorize('admin', 'super-admin'),
  sellerController.adminListSellers
);

router.patch(
  '/admin/:id/verify',
  protect,
  authorize('admin', 'super-admin'),
  validate(verifySellerSchema),
  auditLog('ADMIN_VERIFY_SELLER'),
  sellerController.adminVerifySeller
);

router.get(
  '/admin/payouts',
  protect,
  authorize('admin', 'super-admin'),
  sellerController.adminListPayouts
);

router.patch(
  '/admin/payouts/:payoutId',
  protect,
  authorize('admin', 'super-admin'),
  validate(processPayoutSchema),
  auditLog('ADMIN_PROCESS_PAYOUT'),
  sellerController.adminProcessPayout
);

// ── Public storefront detail (must come AFTER /me/* and /admin/*) ─────────────

router.get('/:idOrSlug', sellerController.getStorefront);

module.exports = router;
