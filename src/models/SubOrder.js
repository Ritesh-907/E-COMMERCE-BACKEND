'use strict';

/**
 * models/SubOrder.js — Seller-Scoped Fulfillment Sub-Order
 * ===========================================================
 * When a customer order contains items from one or more sellers, a SubOrder
 * is created per seller so each vendor can fulfill, ship, and earn
 * commissions independently while the customer interacts with one parent Order.
 */

const mongoose = require('mongoose');
const {
  ORDER_STATUS,
  SHIPPING_METHOD,
  SUB_ORDER_PAYOUT_STATUS,
} = require('../utils/enums');

const SubOrderItemSchema = new mongoose.Schema(
  {
    product:    { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    name:       { type: String, required: true },
    image:      { type: String, default: '' },
    price:      { type: Number, required: true, min: 0 },
    quantity:   { type: Number, required: true, min: 1 },
    subtotal:   { type: Number, required: true, min: 0 },
    variantId:  { type: mongoose.Schema.Types.ObjectId, default: null },
    sku:        { type: String, default: null },
    attributes: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const SubOrderSchema = new mongoose.Schema(
  {
    subOrderNumber: {
      type:   String,
      unique: true,
    },

    parentOrder: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Order',
      required: true,
    },

    buyer: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    seller: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    items: {
      type:     [SubOrderItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message:   'SubOrder must contain at least one item.',
      },
    },

    shippingAddress: {
      street:  { type: String, required: true },
      city:    { type: String, required: true },
      state:   { type: String, required: true },
      zip:     { type: String, required: true },
      country: { type: String, required: true },
      phone:   { type: String },
    },

    shippingMethod: {
      type:    String,
      enum:    Object.values(SHIPPING_METHOD),
      default: SHIPPING_METHOD.STANDARD,
    },

    itemsSubtotal: {
      type:     Number,
      required: true,
      min:      0,
    },

    commissionRate: {
      type:     Number,
      required: true,
      min:      0,
      max:      0.5,
    },

    commissionAmount: {
      type:     Number,
      required: true,
      min:      0,
    },

    sellerNetAmount: {
      type:     Number,
      required: true,
      min:      0,
    },

    fulfillmentStatus: {
      type:    String,
      enum:    Object.values(ORDER_STATUS),
      default: ORDER_STATUS.PENDING,
    },

    trackingNumber: {
      type:    String,
      default: null,
    },

    trackingEvents: {
      type: [
        {
          status:      { type: String, required: true },
          location:    { type: String, default: '' },
          description: { type: String, default: '' },
          timestamp:   { type: Date, default: Date.now },
        },
      ],
      default: [],
    },

    payoutStatus: {
      type:    String,
      enum:    Object.values(SUB_ORDER_PAYOUT_STATUS),
      default: SUB_ORDER_PAYOUT_STATUS.PENDING,
    },

    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

SubOrderSchema.index({ parentOrder: 1 });
SubOrderSchema.index({ seller: 1, fulfillmentStatus: 1, createdAt: -1 });
SubOrderSchema.index({ seller: 1, payoutStatus: 1 });
SubOrderSchema.index({ buyer: 1, createdAt: -1 });

SubOrderSchema.pre('validate', function (next) {
  if (!this.subOrderNumber) {
    const rand = Math.random().toString(16).substring(2, 6).toUpperCase();
    this.subOrderNumber = `SUB-${Date.now().toString(36).toUpperCase()}-${rand}`;
  }
  next();
});

const SubOrder = mongoose.model('SubOrder', SubOrderSchema);
module.exports = SubOrder;
