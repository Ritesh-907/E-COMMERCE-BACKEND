'use strict';

/**
 * models/AuditLog.js — Persistent Security & Administrative Audit Log
 * ===================================================================
 * Stores immutable audit trails for sensitive, administrative, and
 * mutating security operations for compliance and forensics.
 */

const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema(
  {
    action: {
      type:     String,
      required: true,
      index:    true,
    },

    actor: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      default:  null,
      index:    true,
    },

    actorEmail: {
      type:    String,
      default: null,
    },

    actorRole: {
      type:    String,
      default: 'anonymous',
    },

    resource: {
      type:    String,
      default: null,
    },

    resourceId: {
      type:    String,
      default: null,
    },

    method: {
      type:     String,
      required: true,
    },

    path: {
      type:     String,
      required: true,
    },

    statusCode: {
      type:     Number,
      required: true,
    },

    success: {
      type:     Boolean,
      required: true,
    },

    ip: {
      type:    String,
      default: 'unknown',
    },

    userAgent: {
      type:    String,
      default: 'unknown',
    },

    metadata: {
      type:    mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false }, // Immutable — no updates
  }
);

// ── Compound Indexes for Fast Audit Filtering ─────────────────────────────────
AuditLogSchema.index({ action:    1, createdAt: -1 });
AuditLogSchema.index({ actor:     1, createdAt: -1 });
AuditLogSchema.index({ resource:  1, resourceId: 1 });
AuditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', AuditLogSchema);
