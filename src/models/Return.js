'use strict';

/**
 * models/Return.js — Return & Refund Request Schema & Model
 * ==========================================================
 * Tracks RMA (Return Merchandise Authorization) lifecycle:
 * requested → approved/rejected → items_received → refunded
 */

const mongoose = require('mongoose');

const ReturnItemSchema = new mongoose.Schema(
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
    name: {
      type:     String,
      required: true,
    },
    quantity: {
      type:     Number,
      required: true,
      min:      1,
    },
    price: {
      type:     Number,
      required: true,
      min:      0,
    },
    subtotal: {
      type:     Number,
      required: true,
      min:      0,
    },
    reason: {
      type:    String,
      enum:    ['damaged', 'defective', 'wrong_item', 'not_as_described', 'changed_mind', 'other'],
      default: 'other',
    },
  },
  { _id: false }
);

const ReturnSchema = new mongoose.Schema(
  {
    returnNumber: {
      type:   String,
      unique: true,
    },

    order: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Order',
      required: [true, 'Order reference is required.'],
    },

    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'User reference is required.'],
    },

    items: {
      type:     [ReturnItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message:   'At least one item must be returned.',
      },
    },

    refundAmount: {
      type:     Number,
      required: true,
      min:      0,
    },

    customerNote: {
      type:      String,
      maxlength: 1000,
      default:   '',
    },

    adminNote: {
      type:      String,
      maxlength: 1000,
      default:   '',
    },

    status: {
      type:    String,
      enum:    ['requested', 'approved', 'rejected', 'items_received', 'refunded', 'cancelled'],
      default: 'requested',
    },

    stripeRefundId: {
      type:    String,
      default: null,
    },

    refundDestination: {
      type:    String,
      enum:    ['original_payment', 'wallet'],
      default: 'original_payment',
    },

    refundedAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

ReturnSchema.index({ user:   1, createdAt: -1 });
ReturnSchema.index({ order:  1 });
ReturnSchema.index({ status: 1, createdAt: -1 });

// Auto-generate returnNumber before validation
ReturnSchema.pre('validate', function (next) {
  if (!this.returnNumber) {
    const randomHex = Math.random().toString(16).substring(2, 6).toUpperCase();
    this.returnNumber = `RET-${Date.now().toString(36).toUpperCase()}-${randomHex}`;
  }
  next();
});

module.exports = mongoose.model('Return', ReturnSchema);
