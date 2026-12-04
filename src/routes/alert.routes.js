'use strict';

/**
 * routes/alert.routes.js — Product Alert Subscription Routes
 * ============================================================
 * Base path (mounted in index.js): /api/v1/alerts
 */

const express = require('express');

const alertController = require('../controllers/alert.controller');
const { protect }     = require('../middleware/auth.middleware');
const { validate }    = require('../middleware/validate.middleware');
const {
  createAlertSchema,
  listAlertsQuerySchema,
} = require('../validators/alert.validator');

const router = express.Router();

router.use(protect);

router
  .route('/')
  .get(validate(listAlertsQuerySchema, 'query'), alertController.getMyAlerts)
  .post(validate(createAlertSchema), alertController.subscribeAlert);

router.delete('/:id', alertController.deleteAlert);

module.exports = router;
