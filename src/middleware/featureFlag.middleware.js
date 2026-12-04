'use strict';

/**
 * middleware/featureFlag.middleware.js — Route Feature-Flag Guard
 * ===================================================================
 */

const featureFlagService = require('../services/featureFlag.service');
const AppError           = require('../utils/AppError');

/**
 * Gate a route behind a dynamic feature flag.
 * Returns 503 Service Unavailable when the flag is disabled for the caller.
 */
const requireFeature = (flagKey) => async (req, res, next) => {
  try {
    const enabled = await featureFlagService.isFeatureEnabled(flagKey, req.user || null);
    if (!enabled) {
      return next(
        new AppError(`Feature "${flagKey}" is currently disabled.`, 503)
      );
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = { requireFeature };
