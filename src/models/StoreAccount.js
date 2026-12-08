'use strict';

const mongoose = require('mongoose');

const STORE_ACCOUNT_KEYS = ['main', 'promotions', 'payouts', 'refunds', 'tax_reserve'];

const StoreAccountSchema = new mongoose.Schema(
  {
    key: {
      type:     String,
      enum:     STORE_ACCOUNT_KEYS,
      required: true,
      unique:   true,
    },
    name: {
      type:     String,
      required: true,
      trim:     true,
    },
    description: {
      type:    String,
      default: '',
      trim:    true,
    },
    balance: {
      type:    Number,
      default: 0,
      min:     [0, 'Store account balance cannot be negative.'],
    },
    currency: {
      type:      String,
      default:   'usd',
      lowercase: true,
    },
    isActive: {
      type:    Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

StoreAccountSchema.index({ key: 1 }, { unique: true });

const StoreAccount = mongoose.model('StoreAccount', StoreAccountSchema);

module.exports = StoreAccount;
module.exports.STORE_ACCOUNT_KEYS = STORE_ACCOUNT_KEYS;
