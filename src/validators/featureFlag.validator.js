'use strict';

/**
 * validators/featureFlag.validator.js — Feature Flag Schemas
 * ============================================================
 */

const Joi = require('joi');
const { USER_ROLES } = require('../utils/enums');

const upsertFeatureFlagSchema = Joi.object({
  name:              Joi.string().trim().min(2).max(100).optional(),
  description:       Joi.string().trim().max(500).optional().allow(''),
  enabled:           Joi.boolean().required(),
  rolloutPercentage: Joi.number().integer().min(0).max(100).optional().default(100),
  allowedRoles:      Joi.array()
    .items(Joi.string().valid(...Object.values(USER_ROLES)))
    .optional()
    .default([]),
});

module.exports = { upsertFeatureFlagSchema };
