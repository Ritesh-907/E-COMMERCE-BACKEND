'use strict';

/**
 * models/LoyaltyTransaction.js — Loyalty Points Ledger Entry
 * ============================================================
 */

const mongoose = require('mongoose');

const LoyaltyTransactionSchema = new mongoose.Schema(
  {
    account: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'LoyaltyAccount',
      required: true,
    },

    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    type: {
      type:     String,
      enum:     ['earn', 'redeem', 'adjust', 'clawback'],
      required: true,
    },

    points: {
      type:     Number,
      required: true,
      min:      1,
    },

    balanceAfter: {
      type:     Number,
      required: true,
      min:      0,
    },

    description: {
      type:      String,
      trim:      true,
      maxlength: 300,
      default:   '',
    },

    referenceId: {
      type:    String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

LoyaltyTransactionSchema.index({ user: 1, createdAt: -1 });
LoyaltyTransactionSchema.index({ referenceId: 1, type: 1 }, { sparse: true });

const LoyaltyTransaction = mongoose.model('LoyaltyTransaction', LoyaltyTransactionSchema);
module.exports = LoyaltyTransaction;
