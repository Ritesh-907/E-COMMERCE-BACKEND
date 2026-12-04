'use strict';

/**
 * utils/logger.js — Winston Application Logger (IST + JSON + Dev/Prod Files)
 * ==========================================================================
 * Structured JSON logging in Indian Standard Time (IST / UTC+05:30):
 *
 *   Development (NODE_ENV=development):
 *     - Console                     : pretty JSON (debug+)
 *     - logs/dev-combined.log       : single-line JSON (all levels)
 *     - logs/dev-error.log          : single-line JSON (errors only)
 *
 *   Production (NODE_ENV=production):
 *     - Console                     : single-line JSON (warn+)
 *     - logs/prod-combined.log      : single-line JSON (info+)
 *     - logs/prod-error.log         : single-line JSON (errors only)
 *
 *   Test (NODE_ENV=test):
 *     - Silent unless ENABLE_TEST_LOGS=true (writes logs/test-*.log)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLogger, format, transports } = require('winston');

const { combine, errors, printf, splat } = format;

const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30 (India Standard Time)
const LOGS_DIR = path.resolve(__dirname, '../../logs');

const REDACTED_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'confirmpassword',
  'token',
  'refreshtoken',
  'accesstoken',
  'resettoken',
  'verificationtoken',
  'secret',
  'cardnumber',
  'cvv',
  'cvc',
  'ssn',
  'otp',
  'pin',
  'apikey',
  'authorization',
  'cookie',
  'set-cookie',
  'stripe-signature',
  'x-api-key',
]);

/**
 * Format a Date in IST (Asia/Kolkata, UTC+05:30) as ISO-8601:
 * YYYY-MM-DDTHH:mm:ss.SSS+05:30
 */
function getISTTimestamp(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const pad2 = (n) => String(n).padStart(2, '0');
  const pad3 = (n) => String(n).padStart(3, '0');

  return (
    `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}` +
    `T${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}:${pad2(shifted.getUTCSeconds())}` +
    `.${pad3(shifted.getUTCMilliseconds())}+05:30`
  );
}

/**
 * Resolve environment prefix for log filenames.
 */
function getEnvPrefix(env = process.env.NODE_ENV) {
  if (env === 'production') return 'prod';
  if (env === 'test') return 'test';
  return 'dev';
}

/**
 * Resolve all log file paths for a given environment.
 */
function getLogFiles(env = process.env.NODE_ENV) {
  const prefix = getEnvPrefix(env);
  return {
    prefix,
    logsDir: LOGS_DIR,
    access: path.join(LOGS_DIR, `${prefix}-access.log`),
    combined: path.join(LOGS_DIR, `${prefix}-combined.log`),
    error: path.join(LOGS_DIR, `${prefix}-error.log`),
  };
}

/**
 * Safe JSON serializer handling circular refs, BigInt, Error, and Buffer.
 */
function safeStringify(obj, indent = 0) {
  const seen = new WeakSet();
  return JSON.stringify(
    obj,
    (_key, value) => {
      if (typeof value === 'bigint') return value.toString();
      if (Buffer.isBuffer(value)) {
        return { _type: 'Buffer', bytes: value.length };
      }
      if (value instanceof Error) {
        return {
          name: value.name,
          message: value.message,
          code: value.code,
          stack: value.stack,
        };
      }
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '[Circular]';
        seen.add(value);
      }
      return value;
    },
    indent
  );
}

/**
 * Recursively sanitise objects for logging (redacts secrets and caps size/depth).
 */
function sanitiseData(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') {
    return value.length > 4000
      ? `${value.slice(0, 4000)}...[TRUNCATED:${value.length}chars]`
      : value;
  }
  if (typeof value !== 'object') return value;

  if (Buffer.isBuffer(value)) {
    return { _type: 'Buffer', bytes: value.length };
  }
  if (value instanceof Date) {
    return getISTTimestamp(value);
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      code: value.code,
      stack: value.stack,
    };
  }
  if (seen.has(value)) return '[Circular]';
  if (depth >= 6) return '[MaxDepth]';
  seen.add(value);

  if (Array.isArray(value)) {
    const sliced = value.slice(0, 50).map((item) => sanitiseData(item, depth + 1, seen));
    if (value.length > 50) {
      sliced.push(`[+${value.length - 50} more items]`);
    }
    return sliced;
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const lower = k.toLowerCase();
    if (REDACTED_KEYS.has(lower)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = sanitiseData(v, depth + 1, seen);
    }
  }
  return out;
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const LOG_LEVEL = NODE_ENV === 'production' ? 'info' : 'debug';
const logFiles = getLogFiles(NODE_ENV);
const isSilentTest = NODE_ENV === 'test' && !process.env.ENABLE_TEST_LOGS;

function buildJsonFormat(indent = 0) {
  return combine(
    errors({ stack: true }),
    splat(),
    printf(({ level, message, stack, service, env, pid, hostname, requestId, ...meta }) => {
      const payload = {
        timestamp: getISTTimestamp(),
        timezone: 'IST (+05:30)',
        level,
        env,
        service,
        pid,
        hostname,
        ...(requestId ? { requestId } : {}),
        message: stack || message,
        ...meta,
      };
      return safeStringify(payload, indent);
    })
  );
}

const logTransports = [];

if (!isSilentTest) {
  fs.mkdirSync(logFiles.logsDir, { recursive: true });

  // Errors only -> logs/<env>-error.log
  logTransports.push(
    new transports.File({
      filename: logFiles.error,
      level: 'error',
      format: buildJsonFormat(0),
      maxsize: 10 * 1024 * 1024, // 10 MB per file
      maxFiles: 5,
      tailable: true,
    })
  );

  // All levels -> logs/<env>-combined.log
  logTransports.push(
    new transports.File({
      filename: logFiles.combined,
      format: buildJsonFormat(0),
      maxsize: 20 * 1024 * 1024, // 20 MB per file
      maxFiles: 10,
      tailable: true,
    })
  );

  // Console transport in JSON format with IST timestamps
  logTransports.push(
    new transports.Console({
      format: buildJsonFormat(NODE_ENV === 'production' ? 0 : 2),
      level: NODE_ENV === 'production' ? 'warn' : LOG_LEVEL,
    })
  );
} else {
  logTransports.push(new transports.Console({ format: buildJsonFormat(0) }));
}

const logger = createLogger({
  level: LOG_LEVEL,
  defaultMeta: {
    service: 'ecommerce-api',
    env: NODE_ENV,
    pid: process.pid,
    hostname: os.hostname(),
  },
  transports: logTransports,
  exitOnError: false,
});

if (isSilentTest) {
  logger.silent = true;
}

// Attach shared helpers so other modules (HTTP & audit loggers) reuse them
logger.getISTTimestamp = getISTTimestamp;
logger.getEnvPrefix = getEnvPrefix;
logger.getLogFiles = getLogFiles;
logger.safeStringify = safeStringify;
logger.sanitiseData = sanitiseData;
logger.LOGS_DIR = LOGS_DIR;

module.exports = logger;
