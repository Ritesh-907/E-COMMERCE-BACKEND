'use strict';

/**
 * models/RecentlyViewed.js — Per-User Recently Viewed Products
 * ==============================================================
 */

const mongoose = require('mongoose');

const RecentlyViewedSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
      unique:   true,
    },

    items: {
      type: [
        {
          product:  { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
          viewedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

RecentlyViewedSchema.index({ user: 1 }, { unique: true });

const RecentlyViewed = mongoose.model('RecentlyViewed', RecentlyViewedSchema);
module.exports = RecentlyViewed;
