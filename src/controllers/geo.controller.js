'use strict';

/**
 * controllers/geo.controller.js — GeoIP & Storefront Locality Endpoints
 * ======================================================================
 * Exposes free IP-based locality detection and resolved currency/tax context.
 */

const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');
const geoService = require('../services/geo.service');
const currencyService = require('../services/currency.service');
const taxService = require('../services/tax.service');

/**
 * GET /api/v1/geo
 * Returns normalized GeoIP locality for the caller's IP (or optional ?ip=).
 */
exports.getLocality = asyncHandler(async (req, res) => {
  const targetIp = req.query.ip ? String(req.query.ip).trim() : geoService.extractClientIp(req);
  const locality = await geoService.lookupIp(targetIp);

  return successResponse(res, locality, 'Locality detected');
});

/**
 * GET /api/v1/geo/context
 * Returns locality along with resolved storefront currency, locale, and tax rule.
 */
exports.getStorefrontContext = asyncHandler(async (req, res) => {
  const targetIp = req.query.ip ? String(req.query.ip).trim() : geoService.extractClientIp(req);
  const locality = await geoService.lookupIp(targetIp);

  const detectedCurrency = locality?.currency?.code || 'INR';
  const [supportedCurrency, taxRule] = await Promise.all([
    currencyService.getCurrencyInfo(detectedCurrency).catch(() => null),
    taxService
      .resolveTaxRule({
        country: locality?.country_code || '',
        state: locality?.region_code || '',
      })
      .catch(() => null),
  ]);

  const resolvedCurrency = supportedCurrency?.isActive ? supportedCurrency.code : 'INR';

  return successResponse(
    res,
    {
      locality,
      locale: req.locale || 'en',
      currency: {
        detected: detectedCurrency,
        resolved: resolvedCurrency,
        symbol: supportedCurrency?.symbol || locality?.currency?.symbol || '$',
        rate: resolvedCurrency === 'INR' ? 1 : (supportedCurrency?.rate ?? 1),
      },
      tax: taxRule,
    },
    'Storefront locality context resolved'
  );
});
