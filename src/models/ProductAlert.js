'use strict';

/**
 * models/ProductAlert.js — Back-in-Stock & Price-Drop Subscriptions
 * =====================================================================
 */

const mongoose = require('mongoose');
const { PRODUCT_ALERT_TYPE } = require('../utils/enums');

const ProductAlertSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'User reference is required.'],
    },

    product: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Product',
      required: [true, 'Product reference is required.'],
    },

    variantId: {
      type:    mongoose.Schema.Types.ObjectId,
      default: null,
    },

    alertType: {
      type:     String,
      enum:     Object.values(PRODUCT_ALERT_TYPE),
      required: [true, 'Alert type is required.'],
    },

    // Optional target price threshold for price_drop alerts
    targetPrice: {
      type:    Number,
      min:     [0, 'Target price cannot be negative.'],
      default: null,
    },

    priceAtSubscribe: {
      type:    Number,
      min:     [0, 'Price cannot be negative.'],
      default: null,
    },

    isActive: {
      type:    Boolean,
      default: true,
    },

    lastTriggeredAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

ProductAlertSchema.index(
  { user: 1, product: 1, variantId: 1, alertType: 1 },
  { unique: true }
);
ProductAlertSchema.index({ product: 1, alertType: 1, isActive: 1 });
ProductAlertSchema.index({ user: 1, isActive: 1, createdAt: -1 });

const ProductAlert = mongoose.model('ProductAlert', ProductAlertSchema);
module.exports = ProductAlert;
