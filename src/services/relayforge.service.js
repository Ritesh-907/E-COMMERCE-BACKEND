'use strict';

/**
 * services/relayforge.service.js — RelayForge Webhook Publisher & Verifier
 * =========================================================================
 * Bridges e-commerce domain events into RelayForge (`POST /api/v1/events`)
 * and verifies inbound `X-RelayForge-Signature` deliveries.
 */

const crypto = require('crypto');

const REPLAY_WINDOW_SECONDS = 300; // 5 minutes
const DEFAULT_PUBLISH_TIMEOUT_MS = 5000;

function getRelayForgeConfig() {
  return {
    url: (process.env.RELAYFORGE_URL || '').trim().replace(/\/+$/, ''),
    apiKey: (process.env.RELAYFORGE_API_KEY || '').trim(),
    webhookSecret: (process.env.RELAYFORGE_WEBHOOK_SECRET || '').trim(),
  };
}

function isConfigured() {
  const { url, apiKey } = getRelayForgeConfig();
  return Boolean(url && apiKey);
}

/**
 * Publish an event to RelayForge for reliable signed webhook delivery.
 * Safely no-ops (returns null) when RELAYFORGE_URL or RELAYFORGE_API_KEY is unset.
 *
 * @param {string} eventType
 * @param {Record<string, unknown>} payload
 * @param {string} [idempotencyKey]
 * @returns {Promise<object|null>}
 */
async function publishToRelayForge(eventType, payload, idempotencyKey) {
  const { url, apiKey } = getRelayForgeConfig();
  if (!url || !apiKey) {
    return null;
  }

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };

  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const timeoutMs = Number(process.env.RELAYFORGE_TIMEOUT_MS) || DEFAULT_PUBLISH_TIMEOUT_MS;
  const res = await fetch(`${url}/api/v1/events`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ eventType, payload }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = body?.error?.message || body?.message || `HTTP ${res.status}`;
    throw new Error(`RelayForge publish failed (${eventType}): ${message}`);
  }

  return body?.data ?? body;
}

/**
 * Verify RelayForge inbound webhook signature (`v1=<hex>`) over `${ts}.${rawBody}`.
 * Supports comma-separated dual signatures during zero-downtime secret rotation
 * and enforces a +/- 300s timestamp replay window.
 */
function verifyRelayForgeSignature({
  rawBody,
  signatureHeader = '',
  timestampHeader = '',
  secret = getRelayForgeConfig().webhookSecret,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (!secret) {
    return { valid: false, reason: 'RelayForge webhook secret is not configured' };
  }

  const ts = Number(timestampHeader);
  if (!Number.isInteger(ts) || Math.abs(nowSeconds - ts) > REPLAY_WINDOW_SECONDS) {
    return { valid: false, reason: 'Timestamp outside replay window' };
  }

  const rawStr = Buffer.isBuffer(rawBody)
    ? rawBody.toString('utf8')
    : typeof rawBody === 'string'
      ? rawBody
      : JSON.stringify(rawBody || {});

  const signedMessage = `${ts}.${rawStr}`;
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(signedMessage, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');

  const isValid = String(signatureHeader || '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('v1='))
    .some((part) => {
      const actualBuf = Buffer.from(part.slice(3), 'utf8');
      return (
        actualBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(actualBuf, expectedBuf)
      );
    });

  if (!isValid) {
    return { valid: false, reason: 'Invalid RelayForge signature' };
  }

  return { valid: true, timestamp: ts };
}

module.exports = {
  REPLAY_WINDOW_SECONDS,
  getRelayForgeConfig,
  isConfigured,
  publishToRelayForge,
  verifyRelayForgeSignature,
};
