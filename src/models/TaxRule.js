'use strict';

/**
 * models/TaxRule.js — Regional Country/State Tax & VAT Rules
 * ============================================================
 */

const mongoose = require('mongoose');

const TaxRuleSchema = new mongoose.Schema(
  {
    country: {
      type:      String,
      required:  true,
      uppercase: true,
      trim:      true,
      maxlength: 100,
    },

    state: {
      type:      String,
      uppercase: true,
      trim:      true,
      maxlength: 100,
      default:   null,
    },

    name: {
      type:     String,
      required: true,
      trim:     true,
      maxlength: 100,
    },

    // Fractional tax rate (e.g. 0.0825 for 8.25%, 0.20 for 20% VAT)
    rate: {
      type:     Number,
      required: true,
      min:      [0,   'Tax rate cannot be negative.'],
      max:      [0.5, 'Tax rate cannot exceed 50%.'],
    },

    isActive: {
      type:    Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

TaxRuleSchema.index({ country: 1, state: 1 }, { unique: true });
TaxRuleSchema.index({ isActive: 1 });

const TaxRule = mongoose.model('TaxRule', TaxRuleSchema);
module.exports = TaxRule;
