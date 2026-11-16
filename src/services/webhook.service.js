'use strict';

/**
 * services/webhook.service.js — Outbound Webhooks Delivery & Signature Engine
 * ============================================================================
 * Provides secure HMAC-SHA256 signing, delivery dispatch, and lifecycle management
 * for outbound notifications.
 */

const crypto              = require('crypto');
const WebhookSubscription = require('../models/WebhookSubscription');
const logger              = require('../utils/logger');

// ── 1. Cryptographic Helpers ──────────────────────────────────────────────────

/**
 * Generate a cryptographically secure 32-byte hex secret for HMAC signing.
 * @returns {string} 64-character hex string
 */
function generateSecret() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Calculate HMAC-SHA256 signature for a webhook payload string.
 *
 * @param {string} secret
 * @param {string|object} payload
 * @returns {string} sha256=<hex_digest>
 */
function signPayload(secret, payload) {
  const content = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const hmac = crypto.createHmac('sha256', secret).update(content).digest('hex');
  return `sha256=${hmac}`;
}

/**
 * Timing-safe signature verification for received webhook signatures.
 *
 * @param {string} secret
 * @param {string|object} payload
 * @param {string} signatureHeader
 * @returns {boolean}
 */
function verifySignature(secret, payload, signatureHeader) {
  if (!signatureHeader || !secret) return false;
  const expected = signPayload(secret, payload);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signatureHeader),
      Buffer.from(expected)
    );
  } catch {
    return false;
  }
}

// ── 2. Payload Delivery Dispatcher ────────────────────────────────────────────

/**
 * Delivers an HTTP webhook notification to a subscriber endpoint.
 *
 * @param {object} opts
 * @param {string} opts.subscriptionId
 * @param {string} opts.event
 * @param {object} opts.payload
 */
async function deliverPayload({ subscriptionId, event, payload }) {
  const subscription = await WebhookSubscription.findById(subscriptionId);
  if (!subscription || !subscription.isActive) {
    logger.debug('Skipping inactive or deleted webhook subscription', { subscriptionId });
    return { success: false, reason: 'Inactive or deleted subscription' };
  }

  const deliveryBody = {
    id: crypto.randomUUID(),
    event,
    timestamp: new Date().toISOString(),
    data: payload,
  };

  const bodyStr = JSON.stringify(deliveryBody);
  const signature = signPayload(subscription.secret, bodyStr);

  try {
    let responseStatus = 200;

    if (typeof fetch !== 'undefined') {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);

      const response = await fetch(subscription.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Event': event,
          'X-Webhook-ID': deliveryBody.id,
          'X-Webhook-Timestamp': deliveryBody.timestamp,
          'User-Agent': 'Ecommerce-Webhook-Service/1.0',
        },
        body: bodyStr,
        signal: controller.signal,
      });

      clearTimeout(timer);
      responseStatus = response.status;

      if (!response.ok) {
        throw new Error(`Webhook endpoint returned HTTP ${response.status}`);
      }
    }

    // Success: reset failures and record timestamp
    subscription.failureCount = 0;
    subscription.lastTriggeredAt = new Date();
    subscription.lastResponseCode = responseStatus;
    await subscription.save({ validateBeforeSave: false });

    return { success: true, statusCode: responseStatus, deliveryId: deliveryBody.id };
  } catch (err) {
    // Failure: increment failure count and potentially auto-deactivate
    subscription.failureCount = (subscription.failureCount || 0) + 1;
    subscription.lastTriggeredAt = new Date();
    subscription.lastResponseCode = 500;

    if (subscription.failureCount >= 5) {
      subscription.isActive = false;
      logger.warn('Webhook auto-deactivated due to consecutive failures', {
        subscriptionId: subscription._id,
        url: subscription.url,
        failureCount: subscription.failureCount,
      });
    }

    await subscription.save({ validateBeforeSave: false });

    logger.warn('Failed webhook dispatch attempt', {
      subscriptionId: subscription._id,
      url: subscription.url,
      event,
      error: err.message,
    });

    throw err;
  }
}

// ── 3. Event Broadcasting Trigger ─────────────────────────────────────────────

/**
 * Broadcast an event to all subscribers registered for this event or wildcard.
 *
 * @param {string} event - e.g. 'order.created', 'order.paid'
 * @param {object} payload - event payload data
 */
async function trigger(event, payload) {
  try {
    const subscriptions = await WebhookSubscription.find({
      isActive: true,
      events: { $in: [event, '*'] },
    }).lean();

    if (!subscriptions || subscriptions.length === 0) {
      return [];
    }

    const { addWebhookJob } = require('../jobs/webhook.job');
    const promises = subscriptions.map((sub) =>
      addWebhookJob(sub._id.toString(), event, payload).catch((err) => {
        logger.error('Error queuing webhook delivery', { subId: sub._id, error: err.message });
      })
    );

    return await Promise.all(promises);
  } catch (err) {
    logger.error('Error triggering webhook events', { event, error: err.message });
    return [];
  }
}

module.exports = {
  generateSecret,
  signPayload,
  verifySignature,
  deliverPayload,
  trigger,
};
