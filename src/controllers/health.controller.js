'use strict';

/**
 * controllers/health.controller.js — Liveness & Readiness Probes
 * ===============================================================
 * Standardized Kubernetes / Container health checks:
 *   - Liveness (/health/live): verifies HTTP process is alive and responding
 *   - Readiness (/health/ready): verifies DB and Redis connections are ready
 *   - Prometheus (/metrics): exposes real-time Prometheus scrape data
 */

const mongoose = require('mongoose');
const { redisClient } = require('../config/redis');
const { register, refreshQueueMetrics } = require('../config/metrics');
const logger = require('../utils/logger');

/**
 * Liveness Probe: GET /health or /health/live
 * Fast, lightweight check for container orchestrators (k8s / ECS / Docker).
 */
exports.getLiveness = (req, res) => {
  const memoryUsage = process.memoryUsage();

  res.status(200).json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    pid: process.pid,
    environment: process.env.NODE_ENV || 'development',
    version: process.env.npm_package_version || '1.0.0',
    memory: {
      rssMb: Math.round(memoryUsage.rss / 1024 / 1024),
      heapTotalMb: Math.round(memoryUsage.heapTotal / 1024 / 1024),
      heapUsedMb: Math.round(memoryUsage.heapUsed / 1024 / 1024),
    },
  });
};

/**
 * Readiness Probe: GET /health/ready or /health/deep
 * Verifies core database and cache backends can accept live traffic.
 */
exports.getReadiness = async (req, res) => {
  const startTime = Date.now();
  const checks = {
    database: { status: 'down', latencyMs: null },
    redis: { status: 'down', latencyMs: null },
  };

  let isReady = true;

  // 1. Check MongoDB ping
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      const dbStart = Date.now();
      await mongoose.connection.db.admin().ping();
      checks.database = {
        status: 'up',
        latencyMs: Date.now() - dbStart,
      };
    } else {
      checks.database.status = 'connecting_or_disconnected';
      isReady = false;
    }
  } catch (err) {
    checks.database = {
      status: 'down',
      error: err.message,
    };
    isReady = false;
  }

  // 2. Check Redis ping
  try {
    if (redisClient && redisClient.status === 'ready') {
      const redisStart = Date.now();
      const pingRes = await redisClient.ping();
      checks.redis = {
        status: pingRes === 'PONG' ? 'up' : 'degraded',
        latencyMs: Date.now() - redisStart,
      };
    } else {
      // In development or when Redis is optional, mark as degraded without failing hard
      checks.redis.status = 'disconnected';
      if (process.env.NODE_ENV === 'production') {
        isReady = false;
      }
    }
  } catch (err) {
    checks.redis = {
      status: 'down',
      error: err.message,
    };
    if (process.env.NODE_ENV === 'production') {
      isReady = false;
    }
  }

  // 3. Queue health (informational — single failed job does not fail readiness)
  try {
    const { getRegisteredQueues } = require('../jobs/registry');
    const registered = getRegisteredQueues();
    let workersOnline = 0;
    let dlqSize = 0;

    await Promise.all(
      registered.map(async ({ name, queue }) => {
        if (!queue) return;
        if (name === 'dead-letter-queue') {
          const dlqCounts = await queue.getJobCounts('waiting', 'active', 'failed', 'delayed').catch(() => ({}));
          dlqSize = Object.values(dlqCounts).reduce((a, b) => a + Number(b || 0), 0);
        } else if (typeof queue.getWorkersCount === 'function') {
          workersOnline += await queue.getWorkersCount().catch(() => 0);
        }
      })
    );

    checks.queues = {
      status: checks.redis.status === 'up' ? 'up' : 'degraded',
      workersOnline,
      dlqSize,
    };
  } catch (err) {
    checks.queues = { status: 'degraded', error: err.message };
  }

  const statusCode = isReady ? 200 : 503;

  res.status(statusCode).json({
    success: isReady,
    status: isReady ? 'ready' : 'unhealthy',
    timestamp: new Date().toISOString(),
    totalDurationMs: Date.now() - startTime,
    checks,
  });
};

/**
 * Prometheus Metrics Scrape Endpoint: GET /metrics
 */
exports.getMetrics = async (req, res) => {
  try {
    await refreshQueueMetrics();
    res.set('Content-Type', register.contentType);
    const metrics = await register.metrics();
    res.end(metrics);
  } catch (err) {
    logger.error('Failed to generate Prometheus metrics', { error: err.message });
    res.status(500).end(err.message);
  }
};

/**
 * Flush all app-scoped Redis cache keys (ec:*): POST /api/v1/health/cache/flush
 */
exports.flushCache = async (req, res) => {
  const cacheService = require('../services/cache.service');
  await cacheService.flush('*');
  res.status(200).json({
    success: true,
    message: 'Redis cache flushed.',
  });
};
