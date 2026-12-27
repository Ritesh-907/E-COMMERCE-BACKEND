'use strict';

/**
 * services/geo.service.js — Free GeoIP Locality Detection & Caching
 * ==================================================================
 * Resolves visitor IP into structured locality metadata (country, region,
 * city, currency, timezone, languages, ASN) using free no-key APIs:
 *   Primary : ipwho.is (https://ipwho.is/{ip})
 *   Fallback: ipapi.co (https://ipapi.co/{ip}/json/)
 *
 * Results are cached in Redis (`geoip:{ip}`) for 24 hours with an in-memory
 * fallback map so repeated requests do not burn free-tier quotas.
 */

const cache = require('./cache.service');
const logger = require('../utils/logger');

const GEOIP_TTL_SECONDS = 86_400; // 24 hours
const REQUEST_TIMEOUT_MS = 2_000;
const memoryFallbackCache = new Map();

const COUNTRY_CURRENCY_MAP = {
  IN: { name: 'Indian Rupee', code: 'INR', symbol: '₹', native: '₹' },
  US: { name: 'US Dollar', code: 'USD', symbol: '$', native: '$' },
  GB: { name: 'British Pound', code: 'GBP', symbol: '£', native: '£' },
  CA: { name: 'Canadian Dollar', code: 'CAD', symbol: 'C$', native: '$' },
  AU: { name: 'Australian Dollar', code: 'AUD', symbol: 'A$', native: '$' },
  JP: { name: 'Japanese Yen', code: 'JPY', symbol: '¥', native: '¥' },
  SG: { name: 'Singapore Dollar', code: 'SGD', symbol: 'S$', native: '$' },
  AE: { name: 'UAE Dirham', code: 'AED', symbol: 'AED', native: 'د.إ' },
  DE: { name: 'Euro', code: 'EUR', symbol: '€', native: '€' },
  FR: { name: 'Euro', code: 'EUR', symbol: '€', native: '€' },
  IT: { name: 'Euro', code: 'EUR', symbol: '€', native: '€' },
  ES: { name: 'Euro', code: 'EUR', symbol: '€', native: '€' },
  NL: { name: 'Euro', code: 'EUR', symbol: '€', native: '€' },
};

function stripIpv6Prefix(ip) {
  if (!ip) return '';
  const cleaned = String(ip).trim();
  return cleaned.startsWith('::ffff:') ? cleaned.slice(7) : cleaned;
}

/**
 * Extract the best-effort client IP from Express request headers/socket.
 */
function extractClientIp(req) {
  const cfIp = req.headers?.['cf-connecting-ip'];
  const xff = req.headers?.['x-forwarded-for'];
  const xRealIp = req.headers?.['x-real-ip'];

  const candidate =
    cfIp ||
    (typeof xff === 'string' ? xff.split(',')[0] : null) ||
    xRealIp ||
    req.ip ||
    req.socket?.remoteAddress ||
    '';

  return stripIpv6Prefix(candidate);
}

/**
 * Check whether an IP is localhost/private/reserved.
 */
function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

function buildDefaultLocality(ip) {
  const countryCode = (process.env.GEOIP_DEFAULT_COUNTRY || 'IN').toUpperCase();
  const currencyCode = (process.env.GEOIP_DEFAULT_CURRENCY || 'INR').toUpperCase();
  return {
    ip: ip || '127.0.0.1',
    is_local: true,
    is_eu: false,
    city: null,
    region: null,
    region_code: null,
    country_name: countryCode === 'IN' ? 'India' : 'United States',
    country_code: countryCode,
    continent_name: countryCode === 'IN' ? 'Asia' : 'North America',
    continent_code: countryCode === 'IN' ? 'AS' : 'NA',
    latitude: null,
    longitude: null,
    postal: null,
    calling_code: countryCode === 'IN' ? '91' : '1',
    flag: `https://flagcdn.com/w80/${countryCode.toLowerCase()}.png`,
    emoji_flag: null,
    asn: null,
    languages: [{ name: 'English', native: 'English', code: 'en' }],
    currency: {
      name: currencyCode === 'INR' ? 'Indian Rupee' : 'US Dollar',
      code: currencyCode,
      symbol: currencyCode === 'INR' ? '₹' : '$',
      native: currencyCode === 'INR' ? '₹' : '$',
    },
    time_zone: {
      name: countryCode === 'IN' ? 'Asia/Kolkata' : 'America/New_York',
      abbr: countryCode === 'IN' ? 'IST' : 'EST',
      offset: countryCode === 'IN' ? '+0530' : '-0500',
      is_dst: false,
      current_time: new Date().toISOString(),
    },
    provider: 'local-default',
  };
}

async function fetchJsonWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'ecommerce-backend-geoip/1.0' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeIpWhoIs(raw) {
  const tz = raw.timezone || {};
  const cur = raw.currency || {};
  const conn = raw.connection || {};
  const countryCurrency = COUNTRY_CURRENCY_MAP[String(raw.country_code || '').toUpperCase()];
  return {
    ip: raw.ip,
    is_local: false,
    is_eu: Boolean(raw.is_eu),
    city: raw.city || null,
    region: raw.region || null,
    region_code: raw.region_code || null,
    country_name: raw.country || null,
    country_code: raw.country_code || null,
    continent_name: raw.continent || null,
    continent_code: raw.continent_code || null,
    latitude: raw.latitude ?? null,
    longitude: raw.longitude ?? null,
    postal: raw.postal || null,
    calling_code: raw.calling_code ? String(raw.calling_code) : null,
    flag: raw.flag?.img || null,
    emoji_flag: raw.flag?.emoji || null,
    asn: conn.asn
      ? {
          asn: `AS${conn.asn}`,
          name: conn.isp || conn.org || null,
          domain: conn.domain || null,
          type: 'isp',
        }
      : null,
    languages: [],
    currency: {
      name: cur.name || countryCurrency?.name || null,
      code: cur.code || countryCurrency?.code || 'INR',
      symbol: cur.symbol || countryCurrency?.symbol || '₹',
      native: cur.symbol || countryCurrency?.native || '₹',
      plural: cur.plural || null,
    },
    time_zone: {
      name: tz.id || null,
      abbr: tz.abbr || null,
      offset: tz.utc || null,
      is_dst: Boolean(tz.is_dst),
      current_time: tz.current_time || null,
    },
    provider: 'ipwho.is',
  };
}

function normalizeIpApiCo(raw) {
  const langCodes = typeof raw.languages === 'string'
    ? raw.languages.split(',').map((l) => l.trim()).filter(Boolean)
    : [];
  return {
    ip: raw.ip,
    is_local: false,
    is_eu: Boolean(raw.in_eu),
    city: raw.city || null,
    region: raw.region || null,
    region_code: raw.region_code || null,
    country_name: raw.country_name || null,
    country_code: raw.country_code || null,
    continent_name: null,
    continent_code: raw.continent_code || null,
    latitude: raw.latitude ?? null,
    longitude: raw.longitude ?? null,
    postal: raw.postal || null,
    calling_code: raw.country_calling_code ? String(raw.country_calling_code).replace(/^\+/, '') : null,
    flag: raw.country_code
      ? `https://flagcdn.com/w80/${String(raw.country_code).toLowerCase()}.png`
      : null,
    emoji_flag: null,
    asn: raw.asn
      ? {
          asn: raw.asn,
          name: raw.org || null,
          domain: null,
          type: 'isp',
        }
      : null,
    languages: langCodes.map((code) => ({ code: code.split('-')[0], raw: code })),
    currency: {
      name: raw.currency_name || null,
      code: raw.currency || 'USD',
      symbol: raw.currency || '$',
      native: raw.currency || '$',
    },
    time_zone: {
      name: raw.timezone || null,
      abbr: null,
      offset: raw.utc_offset || null,
      is_dst: false,
      current_time: null,
    },
    provider: 'ipapi.co',
  };
}

/**
 * Look up locality metadata for an IP address using Redis cache + free GeoIP APIs.
 */
async function lookupIp(rawIp) {
  const cleanedIp = stripIpv6Prefix(rawIp);
  const targetIp = isPrivateIp(cleanedIp) && process.env.GEOIP_TEST_IP
    ? stripIpv6Prefix(process.env.GEOIP_TEST_IP)
    : cleanedIp;

  if (isPrivateIp(targetIp)) {
    return { ...buildDefaultLocality(targetIp), cached: false };
  }

  const cacheKey = `geoip:${targetIp}`;
  const redisCached = await cache.get(cacheKey);
  if (redisCached) {
    return { ...redisCached, cached: true };
  }

  const memCached = memoryFallbackCache.get(cacheKey);
  if (memCached && memCached.expiresAt > Date.now()) {
    return { ...memCached.data, cached: true };
  }

  let normalized = null;

  try {
    const primary = await fetchJsonWithTimeout(`https://ipwho.is/${encodeURIComponent(targetIp)}`);
    if (primary && primary.success !== false && primary.country_code) {
      normalized = normalizeIpWhoIs(primary);
    }
  } catch (err) {
    logger.debug('Primary GeoIP lookup (ipwho.is) failed, trying fallback', {
      ip: targetIp,
      error: err.message,
    });
  }

  if (!normalized) {
    try {
      const fallback = await fetchJsonWithTimeout(`https://ipapi.co/${encodeURIComponent(targetIp)}/json/`);
      if (fallback && !fallback.error && fallback.country_code) {
        normalized = normalizeIpApiCo(fallback);
      }
    } catch (err) {
      logger.warn('Fallback GeoIP lookup (ipapi.co) failed', {
        ip: targetIp,
        error: err.message,
      });
    }
  }

  if (!normalized) {
    return { ...buildDefaultLocality(targetIp), cached: false, fallback: true };
  }

  await cache.set(cacheKey, normalized, GEOIP_TTL_SECONDS);
  if (memoryFallbackCache.size > 500) {
    memoryFallbackCache.clear();
  }
  memoryFallbackCache.set(cacheKey, {
    data: normalized,
    expiresAt: Date.now() + GEOIP_TTL_SECONDS * 1000,
  });

  return { ...normalized, cached: false };
}

function summarizeGeo(geo) {
  if (!geo || typeof geo !== 'object') return null;
  return {
    countryCode: geo.country_code || null,
    countryName: geo.country_name || null,
    region: geo.region || null,
    city: geo.city || null,
    timezone: geo.time_zone?.name || null,
    currency: geo.currency?.code || null,
    asn: geo.asn?.asn || null,
    isp: geo.asn?.name || null,
    isLocal: Boolean(geo.is_local),
  };
}

module.exports = {
  extractClientIp,
  isPrivateIp,
  lookupIp,
  summarizeGeo,
};
