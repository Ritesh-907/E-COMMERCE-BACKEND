'use strict';

/**
 * routes/currency.routes.js — Multi-Currency Routes
 * ===================================================
 * Base path (mounted in index.js): /api/v1/currencies
 */

const express = require('express');

const currencyController = require('../controllers/currency.controller');
const { protect }        = require('../middleware/auth.middleware');
const { authorize }      = require('../middleware/authorize.middleware');

const router = express.Router();

router.get('/', currencyController.listCurrencies);
router.get('/convert', currencyController.convertCurrency);

router.post(
  '/admin/sync',
  protect,
  authorize('admin', 'super-admin'),
  currencyController.adminSyncCurrencies
);

router.put(
  '/admin/:code',
  protect,
  authorize('admin', 'super-admin'),
  currencyController.adminUpsertCurrency
);

module.exports = router;
