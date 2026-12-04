'use strict';

/**
 * services/tax.service.js — Regional Country & State Tax Calculation
 * ====================================================================
 */

const TaxRule = require('../models/TaxRule');
const { TAX_RATE } = require('../utils/constants');

/**
 * Resolve the applicable tax rule for a shipping address.
 * Order of precedence:
 *   1. Exact (country, state) match
 *   2. Country-wide (country, state: null) match
 *   3. Global default TAX_RATE fallback
 */
async function resolveTaxRule(shippingAddress = {}) {
  const country = String(shippingAddress?.country || '').trim().toUpperCase();
  const state   = String(shippingAddress?.state || '').trim().toUpperCase();

  if (country && state) {
    const stateRule = await TaxRule.findOne({
      country,
      state,
      isActive: true,
    }).lean();
    if (stateRule) {
      return { rate: stateRule.rate, ruleName: stateRule.name, source: 'state_rule' };
    }
  }

  if (country) {
    const countryRule = await TaxRule.findOne({
      country,
      state:    null,
      isActive: true,
    }).lean();
    if (countryRule) {
      return { rate: countryRule.rate, ruleName: countryRule.name, source: 'country_rule' };
    }
  }

  return { rate: TAX_RATE, ruleName: 'Default Tax', source: 'default' };
}

async function calculateRegionalTax(itemsPrice, shippingAddress = {}) {
  const resolved  = await resolveTaxRule(shippingAddress);
  const taxAmount = Math.round(Number(itemsPrice || 0) * resolved.rate * 100) / 100;
  return {
    ...resolved,
    taxAmount,
  };
}

module.exports = {
  resolveTaxRule,
  calculateRegionalTax,
};
