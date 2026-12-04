'use strict';

/**
 * models/SupportTicket.js — Customer Support Tickets & Order Disputes
 * =====================================================================
 */

const mongoose = require('mongoose');

const TicketMessageSchema = new mongoose.Schema(
  {
    sender: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },
    senderRole: {
      type:     String,
      required: true,
    },
    message: {
      type:      String,
      required:  true,
      trim:      true,
      minlength: 1,
      maxlength: 2000,
    },
  },
  {
    timestamps: true,
  }
);

const SupportTicketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type:   String,
      unique: true,
    },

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

    category: {
      type:    String,
      enum:    ['order_issue', 'payment_dispute', 'shipping', 'product_question', 'account', 'other'],
      default: 'order_issue',
    },

    priority: {
      type:    String,
      enum:    ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
    },

    status: {
      type:    String,
      enum:    ['open', 'in_progress', 'waiting_customer', 'resolved', 'closed'],
      default: 'open',
    },

    subject: {
      type:      String,
      required:  true,
      trim:      true,
      minlength: 4,
      maxlength: 200,
    },

    assignedTo: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },

    messages: {
      type:    [TicketMessageSchema],
      default: [],
    },

    resolutionNote: {
      type:      String,
      trim:      true,
      maxlength: 1000,
      default:   '',
    },

    resolvedAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

SupportTicketSchema.index({ user: 1, status: 1, createdAt: -1 });
SupportTicketSchema.index({ status: 1, priority: 1, createdAt: -1 });
SupportTicketSchema.index({ order: 1 });

SupportTicketSchema.pre('validate', function (next) {
  if (!this.ticketNumber) {
    const rand = Math.random().toString(16).substring(2, 6).toUpperCase();
    this.ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}-${rand}`;
  }
  next();
});

const SupportTicket = mongoose.model('SupportTicket', SupportTicketSchema);
module.exports = SupportTicket;
