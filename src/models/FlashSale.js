'use strict';

/**
 * models/FlashSale.js — Time-Windowed Scheduled Flash Sale
 * ==========================================================
 */

const mongoose = require('mongoose');

const FlashSaleItemSchema = new mongoose.Schema(
  {
    product: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Product',
      required: true,
    },
    salePrice: {
      type:     Number,
      required: true,
      min:      [0.01, 'Sale price must be positive.'],
    },
    maxQuantityPerUser: {
      type:    Number,
      default: 5,
      min:     1,
    },
    totalQuota: {
      type:    Number,
      default: null,
      min:     1,
    },
    soldCount: {
      type:    Number,
      default: 0,
      min:     0,
    },
  },
  { _id: false }
);

const FlashSaleSchema = new mongoose.Schema(
  {
    title: {
      type:      String,
      required:  [true, 'Flash sale title is required.'],
      trim:      true,
      maxlength: 120,
    },

    description: {
      type:      String,
      trim:      true,
      maxlength: 500,
      default:   '',
    },

    startsAt: {
      type:     Date,
      required: true,
    },

    endsAt: {
      type:     Date,
      required: true,
    },

    isActive: {
      type:    Boolean,
      default: true,
    },

    items: {
      type:     [FlashSaleItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message:   'Flash sale must contain at least one product.',
      },
    },

    createdBy: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

FlashSaleSchema.index({ isActive: 1, startsAt: 1, endsAt: 1 });
FlashSaleSchema.index({ 'items.product': 1 });

const FlashSale = mongoose.model('FlashSale', FlashSaleSchema);
module.exports = FlashSale;
