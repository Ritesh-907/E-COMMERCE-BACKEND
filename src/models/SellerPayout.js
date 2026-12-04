'use strict';

/**
 * models/SellerPayout.js — Seller Withdrawal / Payout Ledger
 * =============================================================
 */

const mongoose = require('mongoose');
const { PAYOUT_STATUS, PAYOUT_DESTINATION } = require('../utils/enums');

const SellerPayoutSchema = new mongoose.Schema(
  {
    payoutNumber: {
      type:   String,
      unique: true,
    },

    seller: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    sellerProfile: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'SellerProfile',
      required: true,
    },

    amount: {
      type:     Number,
      required: [true, 'Payout amount is required.'],
      min:      [1, 'Minimum payout amount is $1.00.'],
    },

    currency: {
      type:      String,
      default:   'usd',
      lowercase: true,
    },

    destination: {
      type:    String,
      enum:    Object.values(PAYOUT_DESTINATION),
      default: PAYOUT_DESTINATION.STRIPE_CONNECT,
    },

    status: {
      type:    String,
      enum:    Object.values(PAYOUT_STATUS),
      default: PAYOUT_STATUS.REQUESTED,
    },

    stripeTransferId: {
      type:    String,
      default: null,
    },

    notes: {
      type:      String,
      trim:      true,
      maxlength: 500,
      default:   '',
    },

    adminNote: {
      type:      String,
      trim:      true,
      maxlength: 500,
      default:   '',
    },

    processedBy: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },

    processedAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

SellerPayoutSchema.index({ seller: 1, createdAt: -1 });
SellerPayoutSchema.index({ status: 1, createdAt: -1 });

SellerPayoutSchema.pre('validate', function (next) {
  if (!this.payoutNumber) {
    const rand = Math.random().toString(16).substring(2, 6).toUpperCase();
    this.payoutNumber = `PAY-${Date.now().toString(36).toUpperCase()}-${rand}`;
  }
  next();
});

const SellerPayout = mongoose.model('SellerPayout', SellerPayoutSchema);
module.exports = SellerPayout;
