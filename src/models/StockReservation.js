'use strict';

/**
 * models/StockReservation.js — Checkout Inventory Hold Schema
 * ==============================================================
 * Holds stock for a short TTL window (default 15 min) during checkout so
 * concurrent buyers cannot oversell limited inventory.
 */

const mongoose = require('mongoose');

const ReservationItemSchema = new mongoose.Schema(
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
    },
  },
  { _id: false }
);

const StockReservationSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    order: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'Order',
      default: null,
    },

    items: {
      type:     [ReservationItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message:   'Reservation must include at least one item.',
      },
    },

    status: {
      type:    String,
      enum:    ['active', 'converted', 'released', 'expired'],
      default: 'active',
    },

    expiresAt: {
      type:     Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

StockReservationSchema.index({ user: 1, status: 1, createdAt: -1 });
StockReservationSchema.index({ status: 1, expiresAt: 1 });

const StockReservation = mongoose.model('StockReservation', StockReservationSchema);
module.exports = StockReservation;
