'use strict';

/**
 * routes/flashSale.routes.js — Flash Sales Routes
 * =================================================
 * Base path (mounted in index.js): /api/v1/flash-sales
 */

const express = require('express');

const flashSaleController = require('../controllers/flashSale.controller');
const { protect }         = require('../middleware/auth.middleware');
const { authorize }       = require('../middleware/authorize.middleware');
const { validate }        = require('../middleware/validate.middleware');
const {
  createFlashSaleSchema,
  updateFlashSaleSchema,
} = require('../validators/promotions.validator');

const router = express.Router();

router.get('/active', flashSaleController.getActiveFlashSales);

router.use(protect, authorize('admin', 'super-admin'));

router
  .route('/')
  .get(flashSaleController.listAllFlashSales)
  .post(validate(createFlashSaleSchema), flashSaleController.createFlashSale);

router
  .route('/:id')
  .patch(validate(updateFlashSaleSchema), flashSaleController.updateFlashSale)
  .delete(flashSaleController.deleteFlashSale);

module.exports = router;
