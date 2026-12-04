'use strict';

/**
 * validators/alert.validator.js — Product Alert Validation Schemas
 * ===================================================================
 */

const Joi = require('joi');
const { PRODUCT_ALERT_TYPE } = require('../utils/enums');

const objectId = Joi.string()
  .hex()
  .length(24)
  .messages({
    'string.hex':    '{{#label}} must be a valid ID.',
    'string.length': '{{#label}} must be a valid ID.',
  });

const createAlertSchema = Joi.object({
  productId: objectId.required().messages({
    'any.required': 'productId is required.',
  }),

  variantId: objectId.optional().allow(null),

  alertType: Joi.string()
    .valid(...Object.values(PRODUCT_ALERT_TYPE))
    .required()
    .messages({
      'any.only':     `alertType must be one of: ${Object.values(PRODUCT_ALERT_TYPE).join(', ')}.`,
      'any.required': 'alertType is required.',
    }),

  targetPrice: Joi.number()
    .positive()
    .precision(2)
    .optional()
    .allow(null)
    .messages({
      'number.positive': 'targetPrice must be a positive number.',
    }),
});

const listAlertsQuerySchema = Joi.object({
  page:      Joi.number().integer().min(1).optional(),
  limit:     Joi.number().integer().min(1).max(50).optional(),
  alertType: Joi.string().valid(...Object.values(PRODUCT_ALERT_TYPE)).optional(),
  isActive:  Joi.boolean().optional(),
});

module.exports = {
  createAlertSchema,
  listAlertsQuerySchema,
};
