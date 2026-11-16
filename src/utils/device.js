'use strict';

/**
 * utils/device.js — Device Fingerprinting & User-Agent Parsing
 * ==============================================================
 */

const { UAParser } = require('ua-parser-js');
const crypto = require('crypto');

/**
 * Parse a User-Agent string into human-readable device info.
 *
 * @param  {string} uaString
 * @returns {{ browser: string, os: string, device: string, type: string }}
 */
function parseUserAgent(uaString = '') {
  if (!uaString) {
    return {
      browser: 'Unknown',
      os:      'Unknown',
      device:  'Desktop',
      type:    'desktop',
    };
  }

  const parser = new UAParser(uaString);
  const result = parser.getResult();

  const browserName    = result.browser.name || 'Unknown Browser';
  const browserVersion = result.browser.major ? ` ${result.browser.major}` : '';
  const osName         = result.os.name || 'Unknown OS';
  const osVersion      = result.os.version ? ` ${result.os.version}` : '';

  let deviceName = 'Desktop';
  let deviceType = result.device.type || 'desktop';

  if (result.device.vendor || result.device.model) {
    deviceName = [result.device.vendor, result.device.model].filter(Boolean).join(' ');
  } else if (deviceType === 'mobile' || /mobile/i.test(uaString)) {
    deviceName = 'Mobile Device';
    deviceType = 'mobile';
  } else if (deviceType === 'tablet' || /tablet|ipad/i.test(uaString)) {
    deviceName = 'Tablet';
    deviceType = 'tablet';
  }

  return {
    browser: `${browserName}${browserVersion}`,
    os:      `${osName}${osVersion}`,
    device:  deviceName,
    type:    deviceType,
  };
}

/**
 * Generate a consistent device fingerprint hash from IP + User-Agent + optional client deviceId.
 *
 * @param  {string} userAgent
 * @param  {string} ip
 * @param  {string} [clientDeviceId]
 * @returns {string} SHA-256 fingerprint hex
 */
function generateDeviceFingerprint(userAgent = '', ip = '', clientDeviceId = '') {
  if (clientDeviceId) return clientDeviceId;

  return crypto
    .createHash('sha256')
    .update(`${userAgent}|${ip}`)
    .digest('hex')
    .slice(0, 32);
}

module.exports = {
  parseUserAgent,
  generateDeviceFingerprint,
};
