'use strict';

/**
 * config/bullmq.js — Shared BullMQ Redis Connection & Worker Tuning
 * ==================================================================
 * Keeps BullMQ queues/workers isolated from the response cache (`ec:` prefix)
 * by supporting a dedicated `BULLMQ_REDIS_URL` (falling back to `REDIS_URL`),
 * using TLS for `rediss://`, omitting ioredis `keyPrefix`, and setting
 * `maxRetriesPerRequest: null` for blocking worker commands.
 *
 * Upstash Redis Note:
 *   BullMQ requires `maxmemory-policy noeviction`. Tuning `lockDuration`,
 *   `stalledInterval`, and `drainDelay` significantly reduces idle commands.
 */

const { MetricsTime } = require('bullmq');
const logger = require('../utils/logger');

function getBullMQRedisUrl() {
  return process.env.BULLMQ_REDIS_URL || process.env.REDIS_URL || 'redis://127.0.0.1:6379';
}

function getQueuePrefix() {
  return process.env.BULLMQ_PREFIX || 'bullmq';
}

function getBullMQConnectionOptions() {
  const rawUrl = getBullMQRedisUrl();
  try {
    const parsed = new URL(rawUrl);
    return {
      host: parsed.hostname || '127.0.0.1',
      port: Number(parsed.port) || 6379,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      tls: rawUrl.startsWith('rediss://') ? { servername: parsed.hostname } : undefined,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      retryStrategy: (times) => Math.min(times * 1_000, 30_000),
    };
  } catch (err) {
    logger.warn('Failed to parse BULLMQ_REDIS_URL/REDIS_URL, using localhost fallback', {
      error: err.message,
    });
    return {
      host: '127.0.0.1',
      port: 6379,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    };
  }
}

function getTunedWorkerOptions(overrides = {}) {
  return {
    connection: getBullMQConnectionOptions(),
    prefix: getQueuePrefix(),
    lockDuration: Number(process.env.BULLMQ_LOCK_DURATION_MS) || 60_000,
    stalledInterval: Number(process.env.BULLMQ_STALLED_INTERVAL_MS) || 120_000,
    drainDelay: Number(process.env.BULLMQ_DRAIN_DELAY_SEC) || 30,
    metrics: { maxDataPoints: MetricsTime.TWO_WEEKS },
    ...overrides,
  };
}

async function isQueueConnectionReady(queue) {
  if (!queue) return false;
  try {
    const client = await queue.client;
    return Boolean(client && client.status === 'ready');
  } catch {
    return false;
  }
}

module.exports = {
  getBullMQRedisUrl,
  getQueuePrefix,
  getBullMQConnectionOptions,
  getTunedWorkerOptions,
  isQueueConnectionReady,
};
