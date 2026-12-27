'use strict';

/**
 * validators/queue.validator.js — Joi Validation for Admin Queue APIs
 * =====================================================================
 */

const Joi = require('joi');

const MANUAL_JOB_WHITELIST = {
  'email-queue': ['sendEmail'],
  'webhook-queue': ['dispatchWebhook'],
  'scheduler-queue': [
    'cleanup:tokens',
    'cleanup:notifications',
    'cleanup:abandoned-orders',
    'cleanup:expired-reservations',
    'inventory:low-stock',
    'analytics:refresh',
    'abandoned-cart:recover',
    'subscription:renewals',
  ],
  'bulk-queue': ['importProducts', 'exportProducts', 'exportOrders'],
  'notification-queue': ['fanOut'],
};

const listJobsQuerySchema = Joi.object({
  status: Joi.string()
    .valid('all', 'waiting', 'active', 'completed', 'failed', 'delayed')
    .default('all'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  search: Joi.string().trim().max(120).allow('').optional(),
  name: Joi.string().trim().max(120).allow('').optional(),
  startDate: Joi.date().iso().optional(),
  endDate: Joi.date().iso().optional(),
  sort: Joi.string().valid('asc', 'desc').default('desc'),
});

const confirmBodySchema = Joi.object({
  confirm: Joi.boolean().valid(true).required(),
  status: Joi.string().valid('completed', 'failed').optional(),
});

const retryFailedSchema = Joi.object({
  limit: Joi.number().integer().min(1).max(100).default(50),
});

const addManualJobSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  data: Joi.object().default({}),
  delay: Joi.number().integer().min(0).max(86_400_000).optional(),
  priority: Joi.number().integer().min(1).max(20).optional(),
  confirm: Joi.boolean().valid(true).required(),
});

const metricsQuerySchema = Joi.object({
  type: Joi.string().valid('completed', 'failed').default('completed'),
  range: Joi.string().valid('1h', '24h', '7d').default('24h'),
});

module.exports = {
  MANUAL_JOB_WHITELIST,
  listJobsQuerySchema,
  confirmBodySchema,
  retryFailedSchema,
  addManualJobSchema,
  metricsQuerySchema,
};
