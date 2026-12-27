'use strict';

/**
 * middleware/logger.middleware.js — Full-Detail JSON HTTP Request Logger (IST)
 * ===========================================================================
 * Records every API endpoint hit on the server in single-line JSON format with
 * Indian Standard Time (IST / UTC+05:30) timestamps into environment-specific files:
 *
 *   - Development (NODE_ENV=development) -> logs/dev-access.log  (+ console)
 *   - Production  (NODE_ENV=production)  -> logs/prod-access.log
 *   - Test        (NODE_ENV=test)        -> skipped unless ENABLE_TEST_LOGS=true
 */

const fs = require('fs');
const { createLogger, format, transports } = require('winston');
const logger = require('../utils/logger');
const { summarizeGeo } = require('../services/geo.service');

const { getISTTimestamp, getLogFiles, safeStringify, sanitiseData } = logger;

const STATIC_ASSET_RE = /\.(?:css|js|png|jpg|jpeg|gif|svg|ico|woff2?|map)$/i;
const URL_SECRET_PARAM_RE = /([?&](?:token|ticket|resetToken|verificationToken|secret|apiKey)=)([^&\s]+)/gi;

function maskUrlQuerySecrets(url) {
  return String(url || '').replace(URL_SECRET_PARAM_RE, '$1[REDACTED]');
}

/**
 * Skip only browser favicon & static Swagger UI bundle assets so every API
 * endpoint hit (including /health and all /api/* routes) is recorded.
 */
function shouldSkip(req) {
  const url = req.originalUrl || req.url || '';
  if (url === '/favicon.ico') return true;
  if (url.startsWith('/api/v1/docs') && STATIC_ASSET_RE.test(url.split('?')[0])) {
    return true;
  }
  return false;
}

/**
 * Build a complete, sanitised JSON record for an HTTP request/response lifecycle.
 */
function buildHttpLogEntry(req, res, durationMs) {
  const rawUrl = maskUrlQuerySecrets(req.originalUrl || req.url || '');
  const routePattern = req.route?.path ? `${req.baseUrl || ''}${req.route.path}` : null;
  const contentLengthHeader = res.getHeader('content-length');
  const contentLength =
    contentLengthHeader !== undefined
      ? Number(contentLengthHeader) || contentLengthHeader
      : res.locals._responseBytes ?? null;

  const entry = {
    timestamp: getISTTimestamp(),
    timezone: 'IST (+05:30)',
    type: 'http_access',
    env: process.env.NODE_ENV || 'development',
    requestId: req.id || res.getHeader('x-request-id') || null,
    request: {
      method: req.method,
      url: rawUrl,
      path: req.path || rawUrl.split('?')[0],
      route: routePattern,
      protocol: req.protocol,
      httpVersion: req.httpVersion,
      ip: req.ip || req.socket?.remoteAddress || null,
      ...(req.geo ? { geo: summarizeGeo(req.geo) } : {}),
      ...(Array.isArray(req.ips) && req.ips.length > 0 ? { ips: req.ips } : {}),
      headers: sanitiseData(req.headers || {}),
      query: sanitiseData(req.query || {}),
      params: sanitiseData(req.params || {}),
      body: req.body !== undefined ? sanitiseData(req.body) : null,
    },
    user: {
      authenticated: Boolean(req.user),
      id: req.user?._id?.toString() || req.user?.id || null,
      email: req.user?.email || null,
      role: req.user?.role || 'anonymous',
    },
    response: {
      statusCode: res.statusCode,
      statusMessage: res.statusMessage || null,
      durationMs: Number(durationMs.toFixed(2)),
      contentLength,
      headers: sanitiseData(typeof res.getHeaders === 'function' ? res.getHeaders() : {}),
      body:
        res.locals?._responseBody !== undefined
          ? sanitiseData(res.locals._responseBody)
          : null,
    },
  };

  if (res.locals?._error) {
    entry.error = sanitiseData(res.locals._error);
  }

  return entry;
}

/**
 * Create a Winston-backed JSON line logger for HTTP access logs.
 */
function createAccessFileLogger({ filename, consoleOutput = false, silent = false }) {
  const fileTransports = [];

  if (!silent) {
    fs.mkdirSync(logger.LOGS_DIR, { recursive: true });
    fileTransports.push(
      new transports.File({
        filename,
        format: format.printf((info) => safeStringify(info.entry || info, 0)),
        maxsize: 20 * 1024 * 1024, // 20 MB per file
        maxFiles: 10,
        tailable: true,
      })
    );

    if (consoleOutput) {
      fileTransports.push(
        new transports.Console({
          format: format.printf((info) => safeStringify(info.entry || info, 2)),
        })
      );
    }
  } else {
    fileTransports.push(
      new transports.Console({
        format: format.printf((info) => safeStringify(info.entry || info, 0)),
      })
    );
  }

  const instance = createLogger({
    level: 'info',
    transports: fileTransports,
    exitOnError: false,
  });

  if (silent) {
    instance.silent = true;
  }

  return instance;
}

/**
 * Build an Express middleware writing every HTTP request detail in JSON (IST).
 */
function createHttpLogger(options = {}) {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const files = getLogFiles(nodeEnv);
  const isSilentTest = nodeEnv === 'test' && !process.env.ENABLE_TEST_LOGS && !options.filename;

  const accessLogger = createAccessFileLogger({
    filename: options.filename || files.access,
    consoleOutput:
      options.consoleOutput !== undefined
        ? options.consoleOutput
        : nodeEnv !== 'production' && !isSilentTest,
    silent: isSilentTest,
  });

  return function httpLoggerMiddleware(req, res, next) {
    if (shouldSkip(req)) {
      return next();
    }

    const startTimeNs = process.hrtime.bigint();

    // Capture JSON response payload cleanly without altering response behavior
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      res.locals._responseBody = body;
      return originalJson(body);
    };

    const originalSend = res.send.bind(res);
    res.send = (body) => {
      if (res.locals._responseBody === undefined && body !== undefined) {
        if (Buffer.isBuffer(body)) {
          res.locals._responseBytes = body.length;
        } else if (typeof body === 'string') {
          res.locals._responseBytes = Buffer.byteLength(body);
          const contentType = String(res.getHeader('content-type') || '');
          if (contentType.includes('application/json')) {
            try {
              res.locals._responseBody = JSON.parse(body);
            } catch {
              res.locals._responseBody = body;
            }
          }
        } else if (typeof body === 'object') {
          res.locals._responseBody = body;
        }
      }
      return originalSend(body);
    };

    res.on('finish', () => {
      try {
        const durationMs = Number(process.hrtime.bigint() - startTimeNs) / 1e6;
        const entry = buildHttpLogEntry(req, res, durationMs);

        accessLogger.info({ message: 'http_access', entry });

        if (res.statusCode >= 500 && !isSilentTest) {
          logger.error('[HTTP] 5xx server error response', entry);
        }
      } catch (err) {
        logger.warn('HTTP access log failed', { error: err.message });
      }
    });

    next();
  };
}

const httpLogger = createHttpLogger();
httpLogger.createHttpLogger = createHttpLogger;
httpLogger.buildHttpLogEntry = buildHttpLogEntry;
httpLogger.shouldSkip = shouldSkip;

module.exports = httpLogger;
