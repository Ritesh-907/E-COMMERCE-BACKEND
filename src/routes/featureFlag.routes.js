'use strict';

/**
 * routes/featureFlag.routes.js — Feature Flag Routes
 * =====================================================
 * Base path (mounted in index.js): /api/v1/feature-flags
 */

const express = require('express');

const featureFlagController = require('../controllers/featureFlag.controller');
const { protect, optionalAuth } = require('../middleware/auth.middleware');
const { authorize }             = require('../middleware/authorize.middleware');
const { validate }              = require('../middleware/validate.middleware');
const { auditLog }              = require('../middleware/audit.middleware');
const { upsertFeatureFlagSchema } = require('../validators/featureFlag.validator');

const router = express.Router();

router.get('/', optionalAuth, featureFlagController.listFlags);
router.get('/:key', optionalAuth, featureFlagController.getFlag);

router.put(
  '/:key',
  protect,
  authorize('admin', 'super-admin'),
  validate(upsertFeatureFlagSchema),
  auditLog('FEATURE_FLAG_UPSERT'),
  featureFlagController.upsertFlag
);

router.delete(
  '/:key',
  protect,
  authorize('admin', 'super-admin'),
  auditLog('FEATURE_FLAG_DELETE'),
  featureFlagController.deleteFlag
);

module.exports = router;
