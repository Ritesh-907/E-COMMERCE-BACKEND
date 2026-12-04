'use strict';

/**
 * models/GiftCard.js — Purchasable & Redeemable Gift Card Model
 * ===============================================================
 */

const crypto   = require('crypto');
const mongoose = require('mongoose');

function generateGiftCardCode() {
  const raw = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `GC-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

const GiftCardRedemptionSchema = new mongoose.Schema(
  {
    user:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    order:      { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
    amount:     { type: Number, required: true, min: 0.01 },
    redeemedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const GiftCardSchema = new mongoose.Schema(
  {
    code: {
      type:      String,
      unique:    true,
      uppercase: true,
      trim:      true,
    },

    initialBalance: {
      type:     Number,
      required: true,
      min:      [1, 'Gift card initial balance must be at least $1.00.'],
    },

    balance: {
      type:     Number,
      required: true,
      min:      [0, 'Gift card balance cannot be negative.'],
    },

    currency: {
      type:      String,
      default:   'usd',
      lowercase: true,
    },

    purchasedBy: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },

    recipientEmail: {
      type:      String,
      trim:      true,
      lowercase: true,
      default:   '',
    },

    message: {
      type:      String,
      trim:      true,
      maxlength: 300,
      default:   '',
    },

    isActive: {
      type:    Boolean,
      default: true,
    },

    expiresAt: {
      type:    Date,
      default: null,
    },

    redemptions: {
      type:    [GiftCardRedemptionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

GiftCardSchema.index({ code: 1 }, { unique: true });
GiftCardSchema.index({ purchasedBy: 1, createdAt: -1 });
GiftCardSchema.index({ recipientEmail: 1 });

GiftCardSchema.pre('validate', function (next) {
  if (!this.code) {
    this.code = generateGiftCardCode();
  }
  if (this.isNew && this.balance === undefined) {
    this.balance = this.initialBalance;
  }
  next();
});

const GiftCard = mongoose.model('GiftCard', GiftCardSchema);
module.exports = GiftCard;
