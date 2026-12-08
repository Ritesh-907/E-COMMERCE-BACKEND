'use strict';

/**
 * routes/health.routes.js — Health & Metrics Routes
 * ==================================================
 * Mounted at /api/v1/health (and aliases at root level in app.js).
 */

const express = require('express');
const healthController = require('../controllers/health.controller');
const { protect } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/authorize.middleware');
const { deprecate } = require('../middleware/deprecation.middleware');

const router = express.Router();

router.get('/', healthController.getLiveness);
router.get('/live', healthController.getLiveness);
router.get('/ready', healthController.getReadiness);
router.get(
  '/deep',
  deprecate({
    sunsetDate: new Date('2027-01-01T00:00:00.000Z'),
    alternativeUrl: '/api/v1/health/ready',
    infoUrl: 'https://docs.example.com/api/v1/health',
  }),
  healthController.getReadiness
);
router.get('/metrics', healthController.getMetrics);
router.post('/cache/flush', protect, authorize('admin', 'super-admin'), healthController.flushCache);

module.exports = router;
