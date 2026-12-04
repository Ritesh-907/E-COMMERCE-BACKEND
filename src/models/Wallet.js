'use strict';

/**
 * models/Wallet.js — Store Credit / Wallet Schema & Model
 * ========================================================
 * One wallet per user. Balance mutations must go through wallet.service.js
 * so every balance change produces an immutable WalletTransaction ledger entry.
 */

const mongoose = require('mongoose');

const WalletSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'Wallet must belong to a user.'],
      unique:   true,
    },

    balance: {
      type:    Number,
      default: 0,
      min:     [0, 'Wallet balance cannot be negative.'],
    },

    currency: {
      type:      String,
      default:   'usd',
      lowercase: true,
      trim:      true,
    },

    isFrozen: {
      type:    Boolean,
      default: false,
    },

    lastTransactionAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON:     { virtuals: true },
    toObject:   { virtuals: true },
  }
);

WalletSchema.index({ user: 1 }, { unique: true });

const Wallet = mongoose.model('Wallet', WalletSchema);
module.exports = Wallet;
