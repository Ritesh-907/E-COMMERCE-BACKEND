'use strict';

/**
 * models/Subscription.js — Recurring Auto-Reorder Subscription Schema
 * =====================================================================
 */

const mongoose = require('mongoose');
const {
  SUBSCRIPTION_INTERVAL,
  SUBSCRIPTION_STATUS,
  SHIPPING_METHOD,
  PAYMENT_METHOD,
} = require('../utils/enums');

const SubscriptionItemSchema = new mongoose.Schema(
  {
    product: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Product',
      required: true,
    },
    variantId: {
      type:    mongoose.Schema.Types.ObjectId,
      default: null,
    },
    quantity: {
      type:     Number,
      required: true,
      min:      1,
      max:      100,
    },
  },
  { _id: false }
);

const SubscriptionSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    items: {
      type:     [SubscriptionItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message:   'Subscription must contain at least one item.',
      },
    },

    shippingAddress: {
      street:  { type: String, required: true },
      city:    { type: String, required: true },
      state:   { type: String, required: true },
      zip:     { type: String, required: true },
      country: { type: String, required: true },
      phone:   { type: String, required: true },
    },

    shippingMethod: {
      type:    String,
      enum:    Object.values(SHIPPING_METHOD),
      default: SHIPPING_METHOD.STANDARD,
    },

    paymentMethod: {
      type:    String,
      enum:    [PAYMENT_METHOD.WALLET, PAYMENT_METHOD.COD],
      default: PAYMENT_METHOD.WALLET,
    },

    interval: {
      type:     String,
      enum:     Object.values(SUBSCRIPTION_INTERVAL),
      required: true,
    },

    intervalDays: {
      type:     Number,
      required: true,
      min:      1,
    },

    status: {
      type:    String,
      enum:    Object.values(SUBSCRIPTION_STATUS),
      default: SUBSCRIPTION_STATUS.ACTIVE,
    },

    nextRunAt: {
      type:     Date,
      required: true,
    },

    lastRunAt: {
      type:    Date,
      default: null,
    },

    lastOrder: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'Order',
      default: null,
    },

    runCount: {
      type:    Number,
      default: 0,
    },

    failureCount: {
      type:    Number,
      default: 0,
    },

    lastError: {
      type:    String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

SubscriptionSchema.index({ user: 1, status: 1, createdAt: -1 });
SubscriptionSchema.index({ status: 1, nextRunAt: 1 });

const Subscription = mongoose.model('Subscription', SubscriptionSchema);
module.exports = Subscription;
