'use strict';

/**
 * controllers/relayforgeWebhook.controller.js — RelayForge Inbound Webhook Receiver
 * =================================================================================
 * Verifies X-RelayForge-Signature & X-RelayForge-Timestamp against raw JSON Buffer,
 * deduplicates at-least-once deliveries using x-relayforge-event-id, and logs receipt.
 */

const { verifyRelayForgeSignature } = require('../services/relayforge.service');
const logger = require('../utils/logger');

const DEDUPE_TTL_SECONDS = 24 * 60 * 60;
const recentEventIds = new Map();

function getReadyRedis() {
  try {
    const { redisClient } = require('../config/redis');
    return redisClient && redisClient.status === 'ready' ? redisClient : null;
  } catch {
    return null;
  }
}

async function markAndCheckDuplicate(eventId) {
  if (!eventId) return false;

  const redis = getReadyRedis();
  if (redis) {
    try {
      const res = await redis.set(`rf:seen:${eventId}`, '1', 'EX', DEDUPE_TTL_SECONDS, 'NX');
      return res === null;
    } catch {
      // Fall back to in-memory dedupe set
    }
  }

  const now = Date.now();
  if (recentEventIds.has(eventId) && recentEventIds.get(eventId) > now) {
    return true;
  }
  recentEventIds.set(eventId, now + DEDUPE_TTL_SECONDS * 1000);
  if (recentEventIds.size > 1000) {
    const firstKey = recentEventIds.keys().next().value;
    recentEventIds.delete(firstKey);
  }
  return false;
}

/**
 * POST /api/v1/webhooks/relayforge
 * Raw body middleware is mounted in src/app.js BEFORE express.json().
 */
async function handleRelayForgeWebhook(req, res) {
  const signatureHeader = req.header('x-relayforge-signature') || '';
  const timestampHeader = req.header('x-relayforge-timestamp') || '';

  const check = verifyRelayForgeSignature({
    rawBody: req.body,
    signatureHeader,
    timestampHeader,
  });

  if (!check.valid) {
    logger.warn('Rejected RelayForge webhook', { reason: check.reason });
    return res.status(401).json({
      success: false,
      message: check.reason,
    });
  }

  const eventId = req.header('x-relayforge-event-id') || null;
  const deliveryId = req.header('x-relayforge-delivery-id') || null;

  let payload;
  try {
    const rawStr = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body || {});
    payload = rawStr ? JSON.parse(rawStr) : {};
  } catch {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON webhook body',
    });
  }

  const duplicate = await markAndCheckDuplicate(eventId);
  if (duplicate) {
    logger.debug('Duplicate RelayForge webhook delivery skipped', { eventId, deliveryId });
    return res.status(200).json({ received: true, duplicate: true, eventId, deliveryId });
  }

  logger.info('Verified RelayForge webhook received', {
    eventId,
    deliveryId,
    eventType: payload.eventType || req.header('x-relayforge-event-type') || null,
  });

  return res.status(200).json({
    received: true,
    duplicate: false,
    eventId,
    deliveryId,
  });
}

module.exports = {
  handleRelayForgeWebhook,
  _recentEventIds: recentEventIds,
};
