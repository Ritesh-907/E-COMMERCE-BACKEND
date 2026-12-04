'use strict';

/**
 * models/IdempotencyKey.js — Durable Idempotency Store
 * ======================================================
 * Stores in-flight locks and cached responses for idempotent POST endpoints
 * (checkout, payment intent creation, wallet top-ups) with a 24-hour TTL.
 */

const mongoose = require('mongoose');

const IdempotencyKeySchema = new mongoose.Schema(
  {
    key: {
      type:      String,
      required:  true,
      trim:      true,
      maxlength: 128,
    },

    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    method: {
      type:      String,
      required:  true,
      uppercase: true,
    },

    path: {
      type:     String,
      required: true,
    },

    requestHash: {
      type:     String,
      required: true,
    },

    status: {
      type:    String,
      enum:    ['processing', 'completed'],
      default: 'processing',
    },

    statusCode: {
      type:    Number,
      default: null,
    },

    responseBody: {
      type:    mongoose.Schema.Types.Mixed,
      default: null,
    },

    expiresAt: {
      type:    Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
  }
);

IdempotencyKeySchema.index(
  { user: 1, key: 1, method: 1, path: 1 },
  { unique: true }
);
IdempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const IdempotencyKey = mongoose.model('IdempotencyKey', IdempotencyKeySchema);
module.exports = IdempotencyKey;
