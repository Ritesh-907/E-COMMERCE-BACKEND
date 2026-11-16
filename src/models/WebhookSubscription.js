'use strict';

/**
 * models/WebhookSubscription.js — Outbound Webhook Subscriptions
 * ==============================================================
 * Manages webhook endpoints registered by merchants or integrators to
 * receive real-time event notifications with HMAC-SHA256 signatures.
 */

const mongoose = require('mongoose');

const WebhookSubscriptionSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
      index:    true,
    },

    url: {
      type:     String,
      required: [true, 'Webhook endpoint URL is required'],
      trim:     true,
      validate: {
        validator(val) {
          try {
            const parsed = new URL(val);
            return parsed.protocol === 'https:' || parsed.protocol === 'http:';
          } catch {
            return false;
          }
        },
        message: 'Invalid webhook endpoint URL protocol (http or https required)',
      },
    },

    secret: {
      type:     String,
      required: true,
      select:   true, // Needed to sign payloads
    },

    events: {
      type:    [String],
      default: ['*'], // Default to subscribe to all events or specified list
      index:   true,
    },

    description: {
      type:    String,
      trim:    true,
      default: '',
    },

    isActive: {
      type:    Boolean,
      default: true,
      index:   true,
    },

    failureCount: {
      type:    Number,
      default: 0,
    },

    lastTriggeredAt: {
      type:    Date,
      default: null,
    },

    lastResponseCode: {
      type:    Number,
      default: null,
    },

    metadata: {
      type:    mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for querying active subscriptions for specific events
WebhookSubscriptionSchema.index({ isActive: 1, events: 1 });
WebhookSubscriptionSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('WebhookSubscription', WebhookSubscriptionSchema);
