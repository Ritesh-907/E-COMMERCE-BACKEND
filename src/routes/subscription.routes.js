'use strict';

/**
 * routes/subscription.routes.js — Auto-Reorder Subscription Routes
 * ===================================================================
 * Base path (mounted in index.js): /api/v1/subscriptions
 */

const express = require('express');

const subscriptionController = require('../controllers/subscription.controller');
const { protect }            = require('../middleware/auth.middleware');
const { validate }           = require('../middleware/validate.middleware');
const { requireFeature }     = require('../middleware/featureFlag.middleware');
const {
  createSubscriptionSchema,
  updateSubscriptionSchema,
} = require('../validators/subscription.validator');

const router = express.Router();

router.use(protect);

router
  .route('/')
  .get(subscriptionController.getMySubscriptions)
  .post(
    requireFeature('subscriptions'),
    validate(createSubscriptionSchema),
    subscriptionController.createSubscription
  );

router
  .route('/:id')
  .patch(validate(updateSubscriptionSchema), subscriptionController.updateSubscription)
  .delete(subscriptionController.cancelSubscription);

router.post(
  '/:id/run-now',
  requireFeature('subscriptions'),
  subscriptionController.runSubscriptionNow
);

module.exports = router;
