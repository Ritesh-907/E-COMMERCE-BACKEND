'use strict';

/**
 * routes/bulk.routes.js — Bulk Import / Export Routes
 * ======================================================
 * Base path (mounted in index.js): /api/v1/bulk
 */

const express = require('express');
const multer  = require('multer');

const bulkController = require('../controllers/bulk.controller');
const { protect }    = require('../middleware/auth.middleware');
const { authorize }  = require('../middleware/authorize.middleware');
const { auditLog }   = require('../middleware/audit.middleware');
const AppError       = require('../utils/AppError');

const bulkUpload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const name    = (file.originalname || '').toLowerCase();
    const allowed = [
      'text/csv',
      'application/csv',
      'text/plain',
      'application/json',
      'application/vnd.ms-excel',
    ];
    if (
      allowed.includes(file.mimetype) ||
      name.endsWith('.csv') ||
      name.endsWith('.json')
    ) {
      return cb(null, true);
    }
    return cb(new AppError('Only CSV or JSON files are allowed.', 400), false);
  },
});

const router = express.Router();

router.use(protect, authorize('admin', 'seller', 'super-admin'));

router.post(
  '/products/import',
  bulkUpload.single('file'),
  auditLog('BULK_PRODUCTS_IMPORT'),
  bulkController.importProducts
);

router.get('/products/export', bulkController.exportProducts);
router.get('/orders/export', bulkController.exportOrders);

module.exports = router;
