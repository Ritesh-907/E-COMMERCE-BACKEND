'use strict';

/**
 * routes/webhook.routes.js — Outbound Webhooks Routes
 * ===================================================
 * Mounted at /api/v1/webhooks
 */

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const webhookController = require('../controllers/webhook.controller');
const relayforgeWebhookController = require('../controllers/relayforgeWebhook.controller');

const router = express.Router();

// Public HMAC-verified RelayForge webhook receiver (raw Buffer body mounted in app.js)
router.post('/relayforge', relayforgeWebhookController.handleRelayForgeWebhook);

// All webhook management routes require authentication
router.use(protect);

router
  .route('/')
  .post(webhookController.createSubscription)
  .get(webhookController.getMySubscriptions);

router
  .route('/:id')
  .get(webhookController.getSubscriptionById)
  .patch(webhookController.updateSubscription)
  .delete(webhookController.deleteSubscription);

router.post('/:id/test', webhookController.testSubscription);

module.exports = router;
