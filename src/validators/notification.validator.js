'use strict';

/**
 * validators/notification.validator.js — Notification Validation Schemas
 * =========================================================================
 */

const Joi = require('joi');
const { NOTIFICATION_TYPE } = require('../utils/enums');

const listNotificationsQuerySchema = Joi.object({
  page:       Joi.number().integer().min(1).optional(),
  limit:      Joi.number().integer().min(1).max(50).optional(),
  unreadOnly: Joi.boolean().optional(),
  type:       Joi.string()
    .valid(...Object.values(NOTIFICATION_TYPE))
    .optional()
    .messages({
      'any.only': `Type must be one of: ${Object.values(NOTIFICATION_TYPE).join(', ')}.`,
    }),
});

const updateNotificationPreferencesSchema = Joi.object({
  inApp:        Joi.boolean().optional(),
  email:        Joi.boolean().optional(),
  orderUpdates: Joi.boolean().optional(),
  promotions:   Joi.boolean().optional(),
  stockAlerts:  Joi.boolean().optional(),
})
  .min(1)
  .messages({
    'object.min': 'Please provide at least one preference field to update.',
  });

module.exports = {
  listNotificationsQuerySchema,
  updateNotificationPreferencesSchema,
};
