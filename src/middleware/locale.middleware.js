'use strict';

/**
 * middleware/locale.middleware.js — Request Locale & Display Currency Resolver
 * ==============================================================================
 * Extracts `req.locale` from `?lang=` or `Accept-Language` header (default 'en')
 * and `req.currency` from `?currency=` or `X-Currency` header (default 'USD').
 */

function localeMiddleware(req, res, next) {
  const rawLang =
    req.query?.lang ||
    req.headers['accept-language']?.split(',')[0]?.split('-')[0] ||
    'en';

  const cleanLang = String(rawLang)
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 5);

  req.locale = cleanLang || 'en';

  const rawCurrency =
    req.query?.currency ||
    req.headers['x-currency'] ||
    'USD';

  req.currency = String(rawCurrency).trim().toUpperCase().slice(0, 3) || 'USD';

  next();
}

module.exports = localeMiddleware;
