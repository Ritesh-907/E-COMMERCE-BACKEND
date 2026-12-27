'use strict';

/**
 * config/metrics.js — Prometheus Metrics Instrumentation
 * ========================================================
 * Uses prom-client to collect Node.js process metrics (event loop,
 * heap, CPU) and custom HTTP/database transaction metrics.
 */

const client = require('prom-client');

// Create a custom Prometheus Registry
const register = new client.Registry();

// Add default recommended labels across all metrics
register.setDefaultLabels({
  app: 'ecommerce-backend',
  env: process.env.NODE_ENV || 'development',
});

// Collect default system/process metrics
client.collectDefaultMetrics({
  register,
  prefix: 'node_',
  timeout: 5000,
});

// ── Custom HTTP Metrics ───────────────────────────────────────────────────────

/** Counter tracking total HTTP requests handled */
const httpRequestCounter = new client.Counter({
  name: 'http_requests_total',
  help: 'Total count of HTTP requests processed by the server',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

/** Histogram tracking HTTP request duration */
const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

/** Gauge tracking active in-flight HTTP requests */
const httpActiveRequests = new client.Gauge({
  name: 'http_active_requests',
  help: 'Number of active HTTP requests currently being processed',
  labelNames: ['method'],
  registers: [register],
});

// ── Custom Database Metrics ───────────────────────────────────────────────────

/** Counter tracking Mongoose/DB queries */
const dbQueryCounter = new client.Counter({
  name: 'db_queries_total',
  help: 'Total number of database operations executed',
  labelNames: ['operation', 'collection', 'status'],
  registers: [register],
});

// ── BullMQ Queue Gauges ───────────────────────────────────────────────────────

const bullmqQueueJobsGauge = new client.Gauge({
  name: 'bullmq_queue_jobs',
  help: 'Number of BullMQ jobs by queue and state',
  labelNames: ['queue', 'state'],
  registers: [register],
});

const bullmqOldestWaitingGauge = new client.Gauge({
  name: 'bullmq_queue_oldest_waiting_seconds',
  help: 'Age in seconds of the oldest waiting job per queue',
  labelNames: ['queue'],
  registers: [register],
});

const bullmqFailedJobsGauge = new client.Gauge({
  name: 'bullmq_queue_failed_jobs',
  help: 'Current failed job count per queue',
  labelNames: ['queue'],
  registers: [register],
});

const bullmqWorkersOnlineGauge = new client.Gauge({
  name: 'bullmq_queue_workers_online',
  help: 'Number of active BullMQ workers connected per queue',
  labelNames: ['queue'],
  registers: [register],
});

async function refreshQueueMetrics() {
  try {
    const { getRegisteredQueues } = require('../jobs/registry');
    const queues = getRegisteredQueues();
    const now = Date.now();

    await Promise.all(
      queues.map(async ({ name, queue }) => {
        if (!queue) return;
        try {
          const [counts, workerCount, waitingJobs] = await Promise.all([
            queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'),
            typeof queue.getWorkersCount === 'function' ? queue.getWorkersCount().catch(() => 0) : 0,
            queue.getJobs(['waiting'], 0, 0, true).catch(() => []),
          ]);

          for (const [state, val] of Object.entries(counts || {})) {
            bullmqQueueJobsGauge.set({ queue: name, state }, Number(val || 0));
          }
          bullmqFailedJobsGauge.set({ queue: name }, Number(counts?.failed || 0));
          bullmqWorkersOnlineGauge.set({ queue: name }, Number(workerCount || 0));

          const oldestTs = waitingJobs?.[0]?.timestamp;
          const oldestAgeSec = oldestTs ? Math.max(0, (now - oldestTs) / 1000) : 0;
          bullmqOldestWaitingGauge.set({ queue: name }, oldestAgeSec);
        } catch {
          // Ignore transient Redis read errors during scrape
        }
      })
    );
  } catch {
    // Ignore if registry is not yet initialized
  }
}

module.exports = {
  register,
  httpRequestCounter,
  httpRequestDuration,
  httpActiveRequests,
  dbQueryCounter,
  bullmqQueueJobsGauge,
  bullmqOldestWaitingGauge,
  bullmqFailedJobsGauge,
  bullmqWorkersOnlineGauge,
  refreshQueueMetrics,
};
