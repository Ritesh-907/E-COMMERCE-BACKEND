'use strict';

/**
 * middleware/deprecation.middleware.js — API Deprecation & Sunset Headers
 * =======================================================================
 * Compliant with IETF RFC 8594 ("The Sunset HTTP Header Field") and the
 * Deprecation HTTP Header draft.
 *
 * Informs consuming clients and SDKs about impending API sunset dates,
 * migration guidance, and successor version endpoints via standardized headers:
 *   - Deprecation: true (or @unix-epoch)
 *   - Sunset: <HTTP-date>
 *   - Link: <uri>; rel="successor-version"
 *   - Link: <uri>; rel="deprecation"
 *
 * Usage:
 *   router.get('/old-endpoint', deprecate({
 *     sunsetDate: new Date('2027-01-01'),
 *     alternativeUrl: '/api/v2/new-endpoint',
 *     infoUrl: 'https://docs.example.com/migrations/v2'
 *   }), handler);
 */

/**
 * @param {object} [options]
 * @param {Date|string} [options.sunsetDate] - Date after which the endpoint will be removed
 * @param {Date|string} [options.deprecationDate] - Date from which the endpoint is deprecated
 * @param {string} [options.alternativeUrl] - Successor URL path or full URI
 * @param {string} [options.infoUrl] - Documentation link detailing deprecation
 */
function deprecate(options = {}) {
  const { sunsetDate, deprecationDate, alternativeUrl, infoUrl } = options;

  return function deprecationMiddleware(req, res, next) {
    // 1. Deprecation Header (RFC draft)
    if (deprecationDate) {
      const depDate = new Date(deprecationDate);
      if (!isNaN(depDate.getTime())) {
        res.setHeader('Deprecation', `@${Math.floor(depDate.getTime() / 1000)}`);
      } else {
        res.setHeader('Deprecation', 'true');
      }
    } else {
      res.setHeader('Deprecation', 'true');
    }

    // 2. Sunset Header (RFC 8594)
    if (sunsetDate) {
      const sDate = new Date(sunsetDate);
      if (!isNaN(sDate.getTime())) {
        res.setHeader('Sunset', sDate.toUTCString());
      }
    }

    // 3. Link Header(s) for successor and info references
    const links = [];

    if (alternativeUrl) {
      links.push(`<${alternativeUrl}>; rel="successor-version"`);
    }

    if (infoUrl) {
      links.push(`<${infoUrl}>; rel="deprecation"`);
    }

    if (links.length > 0) {
      // Append or set Link header
      const existingLink = res.getHeader('Link');
      if (existingLink) {
        res.setHeader('Link', [existingLink, ...links].join(', '));
      } else {
        res.setHeader('Link', links.join(', '));
      }
    }

    next();
  };
}

module.exports = { deprecate };
