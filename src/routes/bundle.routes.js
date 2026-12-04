'use strict';

/**
 * routes/bundle.routes.js — Product Bundles Routes
 * ==================================================
 * Base path (mounted in index.js): /api/v1/bundles
 */

const express = require('express');

const bundleController = require('../controllers/bundle.controller');
const { protect }      = require('../middleware/auth.middleware');
const { authorize }    = require('../middleware/authorize.middleware');
const { validate }     = require('../middleware/validate.middleware');
const {
  createBundleSchema,
  updateBundleSchema,
} = require('../validators/promotions.validator');

const router = express.Router();

router.get('/', bundleController.listBundles);
router.get('/:idOrSlug', bundleController.getBundle);

router.post('/:id/add-to-cart', protect, bundleController.addBundleToCart);

router.post(
  '/',
  protect,
  authorize('admin', 'seller', 'super-admin'),
  validate(createBundleSchema),
  bundleController.createBundle
);

router
  .route('/:id')
  .patch(
    protect,
    authorize('admin', 'seller', 'super-admin'),
    validate(updateBundleSchema),
    bundleController.updateBundle
  )
  .delete(
    protect,
    authorize('admin', 'seller', 'super-admin'),
    bundleController.deleteBundle
  );

module.exports = router;
