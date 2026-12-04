'use strict';

/**
 * models/ExchangeRate.js — Multi-Currency Exchange Rates (Base: USD)
 * =====================================================================
 */

const mongoose = require('mongoose');

const ExchangeRateSchema = new mongoose.Schema(
  {
    code: {
      type:      String,
      required:  true,
      unique:    true,
      uppercase: true,
      trim:      true,
      minlength: 3,
      maxlength: 3,
    },

    name: {
      type:     String,
      required: true,
      trim:     true,
      maxlength: 60,
    },

    symbol: {
      type:     String,
      required: true,
      trim:     true,
      maxlength: 8,
    },

    // Rate relative to 1 USD
    rate: {
      type:     Number,
      required: true,
      min:      [0.000001, 'Exchange rate must be positive.'],
    },

    isActive: {
      type:    Boolean,
      default: true,
    },

    source: {
      type:    String,
      enum:    ['manual', 'api'],
      default: 'manual',
    },

    lastSyncedAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

ExchangeRateSchema.index({ code: 1 }, { unique: true });

const ExchangeRate = mongoose.model('ExchangeRate', ExchangeRateSchema);
module.exports = ExchangeRate;
