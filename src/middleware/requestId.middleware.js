'use strict';

/**
 * middleware/requestId.middleware.js — Request Correlation ID
 * ============================================================
 * Generates or propagates X-Request-ID across the HTTP lifecycle
 * and creates a Winston child logger containing the requestId.
 */

const crypto = require('crypto');
const logger = require('../utils/logger');

function requestIdMiddleware(req, res, next) {
  // Use existing header if forwarded by an upstream API gateway or reverse proxy
  const requestId = req.headers['x-request-id'] || crypto.randomUUID();

  // Attach to request and response
  req.id = requestId;
  res.setHeader('X-Request-ID', requestId);

  // Attach a contextual Winston child logger
  req.logger = logger.child({ requestId });

  next();
}

module.exports = requestIdMiddleware;
