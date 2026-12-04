'use strict';

/**
 * models/WalletTransaction.js — Immutable Wallet Ledger Entry
 * ==============================================================
 */

const mongoose = require('mongoose');
const { WALLET_TX_TYPE, WALLET_TX_SOURCE } = require('../utils/enums');

const WalletTransactionSchema = new mongoose.Schema(
  {
    wallet: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Wallet',
      required: [true, 'Wallet reference is required.'],
    },

    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'User reference is required.'],
    },

    type: {
      type:     String,
      enum:     Object.values(WALLET_TX_TYPE),
      required: [true, 'Transaction type is required.'],
    },

    amount: {
      type:     Number,
      required: [true, 'Amount is required.'],
      min:      [0.01, 'Amount must be at least 0.01.'],
    },

    balanceAfter: {
      type:     Number,
      required: [true, 'balanceAfter snapshot is required.'],
      min:      [0, 'balanceAfter cannot be negative.'],
    },

    source: {
      type:     String,
      enum:     Object.values(WALLET_TX_SOURCE),
      required: [true, 'Transaction source is required.'],
    },

    description: {
      type:      String,
      trim:      true,
      maxlength: [300, 'Description must not exceed 300 characters.'],
      default:   '',
    },

    // External or domain reference (orderId, returnId, Stripe PaymentIntent ID)
    referenceId: {
      type:    String,
      default: null,
    },

    performedBy: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

WalletTransactionSchema.index({ user: 1, createdAt: -1 });
WalletTransactionSchema.index({ wallet: 1, createdAt: -1 });
WalletTransactionSchema.index({ referenceId: 1, source: 1 }, { sparse: true });

const WalletTransaction = mongoose.model('WalletTransaction', WalletTransactionSchema);
module.exports = WalletTransaction;
