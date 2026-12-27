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

function buildAuditLogFilter(query = {}) {
  const { action, actor, resource, success, startDate, endDate } = query;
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

  return filter;
}

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

// ── getAuditLogs ──────────────────────────────────────────────────────────────

/**
 * GET /api/v1/audit-logs
 * Admin query for audit trail records with multi-dimensional filtering.
 */
exports.getAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const filter = buildAuditLogFilter(req.query);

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

// ── exportAuditLogs ───────────────────────────────────────────────────────────

/**
 * GET /api/v1/audit-logs/export
 * Export matching audit log records as CSV (default) or JSON.
 */
exports.exportAuditLogs = asyncHandler(async (req, res) => {
  const filter = buildAuditLogFilter(req.query);
  const format = String(req.query.format || 'csv').toLowerCase();
  const dateStamp = new Date().toISOString().slice(0, 10);

  const logs = await AuditLog.find(filter)
    .sort({ createdAt: -1 })
    .limit(10000)
    .populate('actor', 'name email role')
    .lean();

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${dateStamp}.json"`);
    return res.status(200).send(JSON.stringify(logs, null, 2));
  }

  const headers = [
    'Timestamp',
    'Action',
    'ActorName',
    'ActorEmail',
    'ActorRole',
    'Resource',
    'ResourceId',
    'Method',
    'Path',
    'StatusCode',
    'Outcome',
    'IP',
    'Location',
  ];

  const rows = logs.map((log) => [
    log.createdAt ? new Date(log.createdAt).toISOString() : '',
    log.action || '',
    log.actor?.name || '',
    log.actor?.email || log.actorEmail || '',
    log.actor?.role || log.actorRole || '',
    log.resource || '',
    log.resourceId || '',
    log.method || '',
    log.path || '',
    log.statusCode ?? '',
    log.success ? 'Success' : 'Failed',
    log.ip || '',
    [log.metadata?.geo?.city, log.metadata?.geo?.countryCode].filter(Boolean).join(', '),
  ].map(escapeCsvCell).join(','));

  const csv = [headers.join(','), ...rows].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${dateStamp}.csv"`);
  return res.status(200).send(csv);
});

// ── clearAuditLogs ────────────────────────────────────────────────────────────

/**
 * DELETE /api/v1/audit-logs
 * Permanently delete all audit log records from MongoDB.
 */
exports.clearAuditLogs = asyncHandler(async (_req, res) => {
  const result = await AuditLog.deleteMany({});
  return successResponse(
    res,
    { deletedCount: result.deletedCount || 0 },
    `Deleted ${result.deletedCount || 0} audit log record(s).`
  );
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
