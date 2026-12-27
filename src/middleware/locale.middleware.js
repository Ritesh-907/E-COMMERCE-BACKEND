'use strict';

/**
 * middleware/locale.middleware.js — Request Locale & Display Currency Resolver
 * ==============================================================================
 * Resolves `req.locale`, `req.currency`, `req.countryCode`, `req.timezone`,
 * and `req.geo` using explicit request overrides first, then Redis-cached
 * GeoIP locality detection.
 *
 * Priority:
 *   1. Explicit query/header (`?lang=`, `Accept-Language`, `?currency=`, `X-Currency`)
 *   2. GeoIP-detected locality (skipped in test env unless `?ip=` is provided)
 *   3. Safe defaults (`'en'`, `'INR'`)
 */

const geoService = require('../services/geo.service');

function sanitizeLang(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 5);
}

async function localeMiddleware(req, res, next) {
  const explicitLang = req.query?.lang || req.headers['accept-language']?.split(',')[0]?.split('-')[0];
  const explicitCurrency = req.query?.currency || req.headers['x-currency'];

  let geo = null;
  const shouldLookupGeo = process.env.NODE_ENV !== 'test' || Boolean(req.query?.ip);

  if (shouldLookupGeo) {
    try {
      const targetIp = req.query?.ip ? String(req.query.ip).trim() : geoService.extractClientIp(req);
      geo = await geoService.lookupIp(targetIp);
    } catch {
      geo = null;
    }
  }

  const geoLang = geo?.languages?.[0]?.code;
  const cleanLang = sanitizeLang(explicitLang || geoLang || 'en');

  const geoCurrency = geo?.currency?.code;
  const rawCurrency = explicitCurrency || geoCurrency || 'INR';
  const cleanCurrency = String(rawCurrency).trim().toUpperCase().slice(0, 3) || 'INR';

  req.geo = geo;
  req.countryCode = geo?.country_code || null;
  req.timezone = geo?.time_zone?.name || null;
  req.locale = cleanLang || 'en';
  req.currency = cleanCurrency;

  if (req.countryCode) {
    res.setHeader('X-Detected-Country', req.countryCode);
  }
  res.setHeader('X-Detected-Currency', req.currency);

  next();
}

module.exports = localeMiddleware;
