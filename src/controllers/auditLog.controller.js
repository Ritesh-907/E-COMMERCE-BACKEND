'use strict';

/**
 * controllers/auditLog.controller.js — Admin Audit Trail Explorer
 * ===============================================================
 * Administrative inspection and querying of immutable security and
 * operational audit trails.
 */

const AuditLog         = require('../models/AuditLog');
const asyncHandler     = require('../utils/asyncHandler');
const AppError         = require('../utils/AppError');
const { successResponse, paginatedResponse } = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');

// ── getAuditLogs ──────────────────────────────────────────────────────────────

/**
 * GET /api/v1/audit-logs
 * Admin query for audit trail records with multi-dimensional filtering.
 */
exports.getAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const { action, actor, resource, success, startDate, endDate } = req.query;

  const filter = {};

  if (action) {
    filter.action = action;
  }

  if (actor) {
    filter.actor = actor;
  }

  if (resource) {
    filter.resource = resource;
  }

  if (success !== undefined) {
    filter.success = success === 'true' || success === true;
  }

  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) {
      filter.createdAt.$gte = new Date(startDate);
    }
    if (endDate) {
      filter.createdAt.$lte = new Date(endDate);
    }
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actor', 'name email role')
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return paginatedResponse(res, logs, buildPaginationMeta(total, page, limit), 'Audit logs retrieved');
});

// ── getAuditLogById ───────────────────────────────────────────────────────────

/**
 * GET /api/v1/audit-logs/:id
 * Retrieve specific audit record details.
 */
exports.getAuditLogById = asyncHandler(async (req, res) => {
  const log = await AuditLog.findById(req.params.id)
    .populate('actor', 'name email role')
    .lean();

  if (!log) {
    throw new AppError('Audit log entry not found', 404);
  }

  return successResponse(res, log, 'Audit log entry retrieved');
});
