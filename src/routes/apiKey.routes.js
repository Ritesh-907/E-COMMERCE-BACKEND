'use strict';

/**
 * routes/apiKey.routes.js — API Key Management Routes
 * =====================================================
 * Base path (mounted in index.js): /api/v1/api-keys
 * All routes require authentication (protect middleware).
 */

const express          = require('express');
const apiKeyController = require('../controllers/apiKey.controller');
const { protect }      = require('../middleware/auth.middleware');
const { auditLog }     = require('../middleware/audit.middleware');
const router           = express.Router();

router.use(protect);

router
  .route('/')
  .get(apiKeyController.getMyApiKeys)
  .post(auditLog('API_KEY_CREATE'), apiKeyController.createApiKey);

router.post('/:id/rotate', auditLog('API_KEY_ROTATE'), apiKeyController.rotateApiKey);
router.delete('/:id', auditLog('API_KEY_REVOKE'), apiKeyController.revokeApiKey);

module.exports = router;
