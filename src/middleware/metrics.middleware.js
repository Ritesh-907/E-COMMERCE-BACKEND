'use strict';

/**
 * middleware/metrics.middleware.js — Prometheus Request Tracker
 * ==============================================================
 * Intercepts requests to observe duration, response status codes,
 * and track active concurrent connections without cardinality explosion.
 */

const {
  httpRequestCounter,
  httpRequestDuration,
  httpActiveRequests,
} = require('../config/metrics');

function metricsMiddleware(req, res, next) {
  // Suppress measuring metrics scraping endpoint itself to prevent skew
  if (req.path === '/metrics') {
    return next();
  }

  const startHrTime = process.hrtime();
  const method = req.method;

  httpActiveRequests.inc({ method });

  res.on('finish', () => {
    httpActiveRequests.dec({ method });

    const diff = process.hrtime(startHrTime);
    const durationSeconds = diff[0] + diff[1] / 1e9;

    // Normalise route path to prevent high-cardinality metric label explosion
    let route = req.baseUrl || '';
    if (req.route && req.route.path) {
      route += req.route.path;
    } else if (!route) {
      route = req.path;
    }

    const statusCode = res.statusCode ? res.statusCode.toString() : 'unknown';

    httpRequestCounter.inc({
      method,
      route,
      status_code: statusCode,
    });

    httpRequestDuration.observe(
      {
        method,
        route,
        status_code: statusCode,
      },
      durationSeconds
    );
  });

  next();
}

module.exports = metricsMiddleware;
