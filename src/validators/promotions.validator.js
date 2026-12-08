'use strict';

/**
 * validators/promotions.validator.js — Gift Cards, Loyalty, Flash Sales & Bundles
 * =================================================================================
 */

const Joi = require('joi');

const objectId = Joi.string().hex().length(24);

// ── Gift Cards ────────────────────────────────────────────────────────────────

const purchaseGiftCardSchema = Joi.object({
  amount:         Joi.number().positive().min(5).max(1000).precision(2).required(),
  recipientEmail: Joi.string().trim().email().optional().allow(''),
  message:        Joi.string().trim().max(300).optional().allow(''),
  expiresAt:      Joi.date().greater('now').optional().allow(null),
});

const adminCreateGiftCardSchema = Joi.object({
  amount:         Joi.number().positive().min(1).max(5000).precision(2).required(),
  code:           Joi.string().trim().uppercase().min(6).max(32).optional(),
  recipientEmail: Joi.string().trim().email().optional().allow(''),
  message:        Joi.string().trim().max(300).optional().allow(''),
  expiresAt:      Joi.date().greater('now').optional().allow(null),
  fundingAccount: Joi.string().valid('main', 'promotions', 'payouts', 'refunds', 'tax_reserve').optional().default('main'),
});

const redeemGiftCardSchema = Joi.object({
  code: Joi.string().trim().uppercase().min(4).max(32).required(),
});

// ── Loyalty ───────────────────────────────────────────────────────────────────

const redeemPointsSchema = Joi.object({
  points: Joi.number().integer().min(100).max(1_000_000).required(),
});

const awardPointsSchema = Joi.object({
  points:      Joi.number().integer().min(1).max(1_000_000).required(),
  description: Joi.string().trim().max(300).optional(),
});

// ── Flash Sales ───────────────────────────────────────────────────────────────

const flashSaleItemSchema = Joi.object({
  product:            objectId.required(),
  salePrice:          Joi.number().positive().precision(2).required(),
  maxQuantityPerUser: Joi.number().integer().min(1).max(50).optional().default(5),
  totalQuota:         Joi.number().integer().min(1).optional().allow(null),
});

const createFlashSaleSchema = Joi.object({
  title:       Joi.string().trim().min(3).max(120).required(),
  description: Joi.string().trim().max(500).optional().allow(''),
  startsAt:    Joi.date().required(),
  endsAt:      Joi.date().greater(Joi.ref('startsAt')).required(),
  isActive:    Joi.boolean().optional().default(true),
  items:       Joi.array().items(flashSaleItemSchema).min(1).max(100).required(),
});

const updateFlashSaleSchema = createFlashSaleSchema
  .fork(['title', 'startsAt', 'endsAt', 'items'], (s) => s.optional())
  .min(1);

// ── Product Bundles ───────────────────────────────────────────────────────────

const createBundleSchema = Joi.object({
  name:        Joi.string().trim().min(3).max(150).required(),
  description: Joi.string().trim().max(1500).optional().allow(''),
  items: Joi.array()
    .items(
      Joi.object({
        product:  objectId.required(),
        quantity: Joi.number().integer().min(1).max(20).optional().default(1),
      })
    )
    .min(2)
    .max(20)
    .required(),
  bundlePrice: Joi.number().positive().precision(2).required(),
  isPublished: Joi.boolean().optional().default(true),
});

const updateBundleSchema = createBundleSchema
  .fork(['name', 'items', 'bundlePrice'], (s) => s.optional())
  .min(1);

module.exports = {
  purchaseGiftCardSchema,
  adminCreateGiftCardSchema,
  redeemGiftCardSchema,
  redeemPointsSchema,
  awardPointsSchema,
  createFlashSaleSchema,
  updateFlashSaleSchema,
  createBundleSchema,
  updateBundleSchema,
};
