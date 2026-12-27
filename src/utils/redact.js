'use strict';

/**
 * utils/redact.js — Job Payload Secret Redaction
 * =================================================
 * Redacts sensitive fields (tokens, passwords, webhook secrets, reset/verify
 * links, emails) ONLY when returning job data via admin APIs. Real values
 * remain intact inside Redis for worker execution.
 */

const SECRET_KEYS = new Set([
  'token',
  'resettoken',
  'verificationtoken',
  'accesstoken',
  'refreshtoken',
  'password',
  'currentpassword',
  'newpassword',
  'secret',
  'webhooksecret',
  'apikey',
  'authorization',
  'stripesignature',
]);

const URL_TOKEN_RE = /([?&](?:token|resetToken|verificationToken|apiKey|secret)=)([^&\s]+)/gi;
const PATH_TOKEN_RE = /(\/(?:verify-email|reset-password)\/)([A-Za-z0-9._-]{8,})/gi;

function maskEmail(email) {
  const str = String(email || '');
  const atIdx = str.indexOf('@');
  if (atIdx <= 1) return '***';
  return `${str[0]}***${str.slice(atIdx)}`;
}

function redactString(value) {
  let out = String(value);
  out = out.replace(URL_TOKEN_RE, '$1[REDACTED]');
  out = out.replace(PATH_TOKEN_RE, '$1[REDACTED]');
  return out;
}

function redactJobData(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value !== 'object') return value;
  if (depth > 8) return '[MAX_DEPTH]';
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactJobData(item, depth + 1, seen));
  }

  const result = {};
  for (const [key, val] of Object.entries(value)) {
    const lower = key.toLowerCase();
    if (SECRET_KEYS.has(lower)) {
      result[key] = '[REDACTED]';
    } else if (lower === 'email' || lower === 'to' || lower === 'adminemail') {
      result[key] = typeof val === 'string' && val.includes('@') ? maskEmail(val) : redactJobData(val, depth + 1, seen);
    } else {
      result[key] = redactJobData(val, depth + 1, seen);
    }
  }
  return result;
}

module.exports = {
  redactJobData,
  maskEmail,
  redactString,
};
