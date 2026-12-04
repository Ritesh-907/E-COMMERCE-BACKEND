'use strict';

/**
 * controllers/featureFlag.controller.js — Feature Flag Controller
 * =================================================================
 */

const featureFlagService = require('../services/featureFlag.service');
const asyncHandler       = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

exports.listFlags = asyncHandler(async (req, res) => {
  const isAdmin = req.user && ['admin', 'super-admin'].includes(req.user.role);
  const raw     = isAdmin && req.query.raw === 'true';
  const flags   = await featureFlagService.listFlags(req.user || null, raw);
  successResponse(res, { flags });
});

exports.getFlag = asyncHandler(async (req, res) => {
  const key     = req.params.key.toLowerCase();
  const enabled = await featureFlagService.isFeatureEnabled(key, req.user || null);
  successResponse(res, { key, enabled });
});

exports.upsertFlag = asyncHandler(async (req, res) => {
  const flag = await featureFlagService.setFeatureFlag(
    req.params.key,
    req.body,
    req.user._id
  );
  successResponse(res, { flag }, `Feature flag "${flag.key}" saved.`);
});

exports.deleteFlag = asyncHandler(async (req, res) => {
  await featureFlagService.deleteFlag(req.params.key);
  successResponse(res, null, `Feature flag "${req.params.key}" deleted.`);
});
