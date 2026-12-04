'use strict';

/**
 * models/LoyaltyAccount.js — Customer Rewards & Tier Account
 * ============================================================
 */

const mongoose = require('mongoose');

const LoyaltyAccountSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
      unique:   true,
    },

    pointsBalance: {
      type:    Number,
      default: 0,
      min:     [0, 'Points balance cannot be negative.'],
    },

    lifetimePoints: {
      type:    Number,
      default: 0,
      min:     0,
    },

    tier: {
      type:    String,
      enum:    ['bronze', 'silver', 'gold', 'platinum'],
      default: 'bronze',
    },
  },
  {
    timestamps: true,
  }
);

LoyaltyAccountSchema.index({ user: 1 }, { unique: true });

LoyaltyAccountSchema.statics.computeTier = function (lifetimePoints) {
  if (lifetimePoints >= 10_000) return 'platinum';
  if (lifetimePoints >= 5_000)  return 'gold';
  if (lifetimePoints >= 1_000)  return 'silver';
  return 'bronze';
};

const LoyaltyAccount = mongoose.model('LoyaltyAccount', LoyaltyAccountSchema);
module.exports = LoyaltyAccount;
