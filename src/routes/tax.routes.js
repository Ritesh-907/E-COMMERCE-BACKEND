'use strict';

/**
 * routes/tax.routes.js — Regional Tax Rule Routes
 * =================================================
 * Base path (mounted in index.js): /api/v1/tax-rules
 */

const express = require('express');

const taxController = require('../controllers/tax.controller');
const { protect }   = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/authorize.middleware');

const router = express.Router();

router.post('/preview', taxController.previewTax);

router.use(protect, authorize('admin', 'super-admin'));

router
  .route('/')
  .get(taxController.listTaxRules)
  .post(taxController.createTaxRule);

router
  .route('/:id')
  .patch(taxController.updateTaxRule)
  .delete(taxController.deleteTaxRule);

module.exports = router;
