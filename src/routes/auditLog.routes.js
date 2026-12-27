'use strict';

/**
 * routes/auditLog.routes.js — Admin Audit Log Routes
 * ==================================================
 * Mounted at /api/v1/audit-logs
 */

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/authorize.middleware');
const auditLogController = require('../controllers/auditLog.controller');

const router = express.Router();

// All audit log operations require admin or super-admin privileges
router.use(protect, authorize('admin', 'super-admin'));

router.get('/', auditLogController.getAuditLogs);
router.get('/export', auditLogController.exportAuditLogs);
router.delete('/', auditLogController.clearAuditLogs);
router.get('/:id', auditLogController.getAuditLogById);

module.exports = router;
