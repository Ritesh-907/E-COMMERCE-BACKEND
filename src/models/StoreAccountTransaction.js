'use strict';

const mongoose = require('mongoose');

const StoreAccountTransactionSchema = new mongoose.Schema(
  {
    account: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'StoreAccount',
      required: true,
    },
    accountKey: {
      type:     String,
      required: true,
    },
    type: {
      type:     String,
      enum:     ['credit', 'debit', 'transfer'],
      required: true,
    },
    amount: {
      type:     Number,
      required: true,
      min:      [0.01, 'Amount must be positive.'],
    },
    balanceAfter: {
      type:     Number,
      required: true,
    },
    source: {
      type:     String,
      default:  'manual',
      trim:     true,
    },
    referenceId: {
      type:    String,
      default: null,
    },
    description: {
      type:    String,
      default: '',
      trim:    true,
    },
    performedBy: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },
  },
  { timestamps: true }
);

StoreAccountTransactionSchema.index({ accountKey: 1, createdAt: -1 });

module.exports = mongoose.model('StoreAccountTransaction', StoreAccountTransactionSchema);
