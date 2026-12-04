'use strict';

/**
 * services/currency.service.js — Multi-Currency Conversion & Live Free API Sync
 * ===============================================================================
 * Uses free, zero-API-key exchange rate APIs (Open ExchangeRate-API primary,
 * Frankfurter ECB API fallback), cached in Redis/memory, with MongoDB manual
 * overrides (`ExchangeRate`) and offline `DEFAULT_RATES` fallback.
 */

const ExchangeRate = require('../models/ExchangeRate');
const cacheService = require('./cache.service');
const AppError     = require('../utils/AppError');
const logger       = require('../utils/logger');

const DEFAULT_RATES = Object.freeze({
  USD: { code: 'USD', name: 'US Dollar',          symbol: '$',   rate: 1 },
  EUR: { code: 'EUR', name: 'Euro',               symbol: '€',   rate: 0.92 },
  GBP: { code: 'GBP', name: 'British Pound',      symbol: '£',   rate: 0.79 },
  INR: { code: 'INR', name: 'Indian Rupee',       symbol: '₹',   rate: 83.5 },
  CAD: { code: 'CAD', name: 'Canadian Dollar',    symbol: 'C$',  rate: 1.36 },
  AUD: { code: 'AUD', name: 'Australian Dollar',  symbol: 'A$',  rate: 1.53 },
  JPY: { code: 'JPY', name: 'Japanese Yen',       symbol: '¥',   rate: 155 },
});

const EXTRA_SYMBOLS = Object.freeze({
  AED: 'د.إ',
  BRL: 'R$',
  CHF: 'CHF',
  CNY: '¥',
  HKD: 'HK$',
  KRW: '₩',
  MXN: 'MX$',
  NZD: 'NZ$',
  SAR: '﷼',
  SEK: 'kr',
  SGD: 'S$',
  ZAR: 'R',
});

const CURRENCIES_CACHE_KEY      = 'currencies:all';
const LIVE_RATES_CACHE_KEY      = 'currencies:live_api';
const PRIMARY_FREE_API_URL      = process.env.EXCHANGE_RATE_API_URL || 'https://open.er-api.com/v6/latest/USD';
const FALLBACK_FRANKFURTER_URL  = 'https://api.frankfurter.app/latest?from=USD';
const LIVE_API_TIMEOUT_MS       = Number(process.env.EXCHANGE_RATE_TIMEOUT_MS || 4000);
const LIVE_RATES_TTL_SECONDS    = Number(process.env.EXCHANGE_RATE_TTL_SECONDS || 3600);

// In-process fallback cache when Redis is unavailable so live API isn't called per request
let memoryLiveCache = { data: null, expiresAt: 0 };

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'VND']);

let currencyNameFormatter = null;
try {
  currencyNameFormatter = new Intl.DisplayNames(['en'], { type: 'currency' });
} catch {
  currencyNameFormatter = null;
}

function getCurrencyMetadata(code) {
  const clean = String(code || '').trim().toUpperCase();
  const def = DEFAULT_RATES[clean];
  let name = def?.name;
  if (!name && currencyNameFormatter) {
    try {
      name = currencyNameFormatter.of(clean);
    } catch {
      name = clean;
    }
  }
  return {
    code:   clean,
    name:   name || clean,
    symbol: def?.symbol || EXTRA_SYMBOLS[clean] || clean,
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = LIVE_API_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method:  'GET',
      headers: { Accept: 'application/json' },
      signal:  controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch live USD-based rates from free no-key APIs.
 * Returns `{ provider, updatedAt, rates }` or `null` if both providers fail.
 */
async function fetchLiveRatesFromFreeApi() {
  // 1. Primary: open.er-api.com (160+ currencies, no key required)
  try {
    const data = await fetchJsonWithTimeout(PRIMARY_FREE_API_URL);
    if (data && data.rates && typeof data.rates === 'object') {
      return {
        provider:  PRIMARY_FREE_API_URL.includes('frankfurter') ? 'frankfurter' : 'open.er-api.com',
        updatedAt: data.time_last_update_utc || data.date || new Date().toISOString(),
        rates:     { USD: 1, ...data.rates },
      };
    }
  } catch (err) {
    logger.warn('Primary free currency API failed, trying fallback', {
      url:   PRIMARY_FREE_API_URL,
      error: err.message,
    });
  }

  // 2. Fallback: api.frankfurter.app (ECB rates, no key required)
  try {
    const data = await fetchJsonWithTimeout(FALLBACK_FRANKFURTER_URL);
    if (data && data.rates && typeof data.rates === 'object') {
      return {
        provider:  'api.frankfurter.app',
        updatedAt: data.date || new Date().toISOString(),
        rates:     { USD: 1, ...data.rates },
      };
    }
  } catch (err) {
    logger.warn('Fallback free currency API failed, using stored/default rates', {
      url:   FALLBACK_FRANKFURTER_URL,
      error: err.message,
    });
  }

  return null;
}

async function clearCurrencyCache() {
  memoryLiveCache = { data: null, expiresAt: 0 };
  await Promise.all([
    cacheService.del(CURRENCIES_CACHE_KEY),
    cacheService.del(LIVE_RATES_CACHE_KEY),
  ]);
}

/**
 * Cached wrapper around live free API rates.
 * Skipped automatically in `NODE_ENV === 'test'` unless explicitly invoked via `syncLiveRates`.
 */
async function getCachedLiveRates() {
  if (process.env.NODE_ENV === 'test') {
    return null;
  }

  if (memoryLiveCache.data && Date.now() < memoryLiveCache.expiresAt) {
    return memoryLiveCache.data;
  }

  const live = await cacheService.remember(LIVE_RATES_CACHE_KEY, LIVE_RATES_TTL_SECONDS, async () => {
    const fetched = await fetchLiveRatesFromFreeApi();
    return fetched || null;
  });

  if (live) {
    memoryLiveCache = {
      data:      live,
      expiresAt: Date.now() + LIVE_RATES_TTL_SECONDS * 1000,
    };
  }

  return live;
}

async function listCurrencies() {
  return cacheService.remember(CURRENCIES_CACHE_KEY, 300, async () => {
    const [dbRates, livePayload] = await Promise.all([
      ExchangeRate.find({ isActive: true }).lean(),
      getCachedLiveRates(),
    ]);

    const map = new Map(
      Object.values(DEFAULT_RATES).map((r) => [
        r.code,
        { ...r, isActive: true, source: 'default' },
      ])
    );

    // Layer 2: Live free API rates (override defaults, add extra supported ISO codes)
    if (livePayload && livePayload.rates) {
      for (const [rawCode, rawRate] of Object.entries(livePayload.rates)) {
        const code = String(rawCode).trim().toUpperCase();
        const rate = Number(rawRate);
        if (code.length !== 3 || !Number.isFinite(rate) || rate <= 0) continue;

        const meta = getCurrencyMetadata(code);
        map.set(code, {
          code:         meta.code,
          name:         meta.name,
          symbol:       meta.symbol,
          rate,
          isActive:     true,
          source:       'api',
          provider:     livePayload.provider,
          lastSyncedAt: livePayload.updatedAt,
        });
      }
    }

    // Layer 3: Admin DB records (manual DB overrides ALWAYS take highest priority)
    for (const r of dbRates) {
      const existing = map.get(r.code);
      if (r.source === 'api' && existing && existing.source === 'api') {
        // Keep fresher live API rate if available
        continue;
      }
      map.set(r.code, {
        code:         r.code,
        name:         r.name,
        symbol:       r.symbol,
        rate:         r.rate,
        isActive:     r.isActive,
        source:       r.source || 'manual',
        lastSyncedAt: r.lastSyncedAt || r.updatedAt || null,
      });
    }

    return Array.from(map.values());
  });
}

async function syncLiveRates({ codes = null, overwriteManual = false } = {}) {
  const live = await fetchLiveRatesFromFreeApi();
  if (!live) {
    throw new AppError('Unable to fetch live rates from free currency APIs.', 502);
  }

  const filterCodes =
    Array.isArray(codes) && codes.length > 0
      ? new Set(codes.map((c) => String(c).trim().toUpperCase()))
      : null;

  const existingDocs = await ExchangeRate.find().select('code source').lean();
  const manualSet = new Set(
    existingDocs.filter((d) => (d.source || 'manual') === 'manual').map((d) => d.code)
  );

  const ops = [];
  const now = new Date();

  for (const [rawCode, rawRate] of Object.entries(live.rates)) {
    const code = String(rawCode).trim().toUpperCase();
    const rate = Number(rawRate);
    if (code.length !== 3 || !Number.isFinite(rate) || rate <= 0) continue;
    if (filterCodes && !filterCodes.has(code)) continue;
    if (!overwriteManual && manualSet.has(code)) continue;

    const meta = getCurrencyMetadata(code);
    ops.push({
      updateOne: {
        filter: { code },
        update: {
          $set: {
            code,
            name:         meta.name,
            symbol:       meta.symbol,
            rate,
            isActive:     true,
            source:       'api',
            lastSyncedAt: now,
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length > 0) {
    await ExchangeRate.bulkWrite(ops);
  }

  await clearCurrencyCache();

  return {
    provider:      live.provider,
    updatedAt:     live.updatedAt,
    syncedCount:   ops.length,
    skippedManual: overwriteManual ? 0 : manualSet.size,
  };
}

async function getCurrencyInfo(code = 'USD') {
  const clean = String(code || 'USD').trim().toUpperCase();
  const list  = await listCurrencies();
  const found = list.find((c) => c.code === clean);
  if (!found) {
    throw new AppError(`Unsupported currency code: ${clean}`, 400);
  }
  return found;
}

function roundForCurrency(amount, code = 'USD') {
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return Math.round(amount);
  return Math.round(amount * 100) / 100;
}

async function convertAmount(amount, fromCode = 'USD', toCode = 'USD') {
  const fromClean = String(fromCode || 'USD').trim().toUpperCase();
  const toClean   = String(toCode || 'USD').trim().toUpperCase();
  const list      = await listCurrencies();
  const fromInfo  = list.find((c) => c.code === fromClean);
  if (!fromInfo) {
    throw new AppError(`Unsupported currency code: ${fromClean}`, 400);
  }
  const toInfo = list.find((c) => c.code === toClean);
  if (!toInfo) {
    throw new AppError(`Unsupported currency code: ${toClean}`, 400);
  }
  const usdValue  = Number(amount) / fromInfo.rate;
  const converted = roundForCurrency(usdValue * toInfo.rate, toInfo.code);
  return {
    amount:          Number(amount),
    from:            fromInfo.code,
    to:              toInfo.code,
    rate:            Math.round((toInfo.rate / fromInfo.rate) * 1_000_000) / 1_000_000,
    convertedAmount: converted,
    symbol:          toInfo.symbol,
    source:          toInfo.source || 'default',
  };
}

async function upsertCurrencyRate(code, { name, symbol, rate, isActive = true }) {
  const clean = String(code || '').trim().toUpperCase();
  if (clean.length !== 3) {
    throw new AppError('Currency code must be a 3-letter ISO code.', 400);
  }

  const meta = getCurrencyMetadata(clean);
  const doc = await ExchangeRate.findOneAndUpdate(
    { code: clean },
    {
      $set: {
        code:         clean,
        name:         name || meta.name,
        symbol:       symbol || meta.symbol,
        rate:         Number(rate),
        isActive:     Boolean(isActive),
        source:       'manual',
        lastSyncedAt: new Date(),
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  await cacheService.del(CURRENCIES_CACHE_KEY);
  return doc;
}

/**
 * Apply product/category translation fields for the requested locale (if present).
 */
function localizeDocument(doc, locale = 'en') {
  if (!doc || !locale || locale === 'en') return doc;

  const obj   = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const trans = obj.translations;
  if (!trans) return obj;

  const entry =
    typeof trans.get === 'function' ? trans.get(locale) : trans[locale];
  if (!entry) return obj;

  if (entry.name)        obj.name        = entry.name;
  if (entry.description) obj.description = entry.description;
  if (entry.shortDesc)   obj.shortDesc   = entry.shortDesc;
  obj.locale = locale;
  return obj;
}

/**
 * Attach converted display currency fields to a product object when currency != USD.
 */
function attachDisplayCurrency(doc, currencyInfo) {
  if (!doc || !currencyInfo || currencyInfo.code === 'USD') return doc;

  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.displayCurrency = currencyInfo.code;
  obj.currencySymbol  = currencyInfo.symbol;
  obj.exchangeRate    = currencyInfo.rate;
  if (obj.price !== undefined) {
    obj.displayPrice = roundForCurrency(obj.price * currencyInfo.rate, currencyInfo.code);
  }
  if (obj.comparePrice !== undefined && obj.comparePrice !== null) {
    obj.displayComparePrice = roundForCurrency(
      obj.comparePrice * currencyInfo.rate,
      currencyInfo.code
    );
  }
  return obj;
}

module.exports = {
  listCurrencies,
  getCurrencyInfo,
  convertAmount,
  upsertCurrencyRate,
  syncLiveRates,
  clearCurrencyCache,
  fetchLiveRatesFromFreeApi,
  roundForCurrency,
  localizeDocument,
  attachDisplayCurrency,
};
