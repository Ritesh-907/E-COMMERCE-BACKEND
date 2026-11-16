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

module.exports = {
  register,
  httpRequestCounter,
  httpRequestDuration,
  httpActiveRequests,
  dbQueryCounter,
};
