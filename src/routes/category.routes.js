'use strict';

/**
 * routes/category.routes.js — Category Routes
 * ==============================================
 * Base path (mounted in index.js): /api/v1/categories
 */

const express = require('express');

const categoryController = require('../controllers/category.controller');
const { protect }        = require('../middleware/auth.middleware');
const { authorize }      = require('../middleware/authorize.middleware');
const { uploadSingle }   = require('../middleware/upload.middleware');

const router = express.Router();

// ── Public routes ─────────────────────────────────────────────────────────────

// GET /api/v1/categories
// ?format=tree returns nested structure; default is flat list
// Categories list is cached in category.controller.js while product counts stay live
router.get('/', categoryController.getAllCategories);

// GET /api/v1/categories/:id  (accepts both ObjectId and slug)
router.get('/:id', categoryController.getCategoryById);

// ── Admin routes ──────────────────────────────────────────────────────────────

// POST /api/v1/categories
router.post(
  '/',
  protect,
  authorize('admin'),
  uploadSingle('image'),
  categoryController.createCategory
);

// PATCH /api/v1/categories/:id
router.patch(
  '/:id',
  protect,
  authorize('admin'),
  uploadSingle('image'),
  categoryController.updateCategory
);

// DELETE /api/v1/categories/:id
router.delete(
  '/:id',
  protect,
  authorize('admin'),
  categoryController.deleteCategory
);

module.exports = router;