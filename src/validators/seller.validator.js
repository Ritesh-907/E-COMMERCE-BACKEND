'use strict';

/**
 * validators/seller.validator.js — Multi-Vendor Marketplace Schemas
 * ===================================================================
 */

const Joi = require('joi');
const {
  ORDER_STATUS,
  SELLER_VERIFICATION_STATUS,
  PAYOUT_DESTINATION,
} = require('../utils/enums');

const addressSchema = Joi.object({
  street:  Joi.string().trim().max(200).optional().allow(''),
  city:    Joi.string().trim().max(100).optional().allow(''),
  state:   Joi.string().trim().max(100).optional().allow(''),
  zip:     Joi.string().trim().max(20).optional().allow(''),
  country: Joi.string().trim().max(100).optional().default('US'),
});

const applySellerSchema = Joi.object({
  storeName: Joi.string().trim().min(3).max(80).required().messages({
    'string.min':   'Store name must be at least 3 characters.',
    'string.max':   'Store name must not exceed 80 characters.',
    'any.required': 'Store name is required.',
  }),
  description:     Joi.string().trim().max(2000).optional().allow(''),
  supportEmail:    Joi.string().trim().email().optional().allow(''),
  supportPhone:    Joi.string().trim().max(30).optional().allow(''),
  businessAddress: addressSchema.optional(),
  stripeAccountId: Joi.string().trim().max(100).optional().allow(null, ''),
});

const updateSellerProfileSchema = applySellerSchema
  .fork(['storeName'], (s) => s.optional())
  .min(1)
  .messages({
    'object.min': 'Provide at least one field to update.',
  });

const verifySellerSchema = Joi.object({
  status: Joi.string()
    .valid(
      SELLER_VERIFICATION_STATUS.APPROVED,
      SELLER_VERIFICATION_STATUS.REJECTED,
      SELLER_VERIFICATION_STATUS.SUSPENDED
    )
    .required(),
  rejectionReason: Joi.string().trim().max(500).optional().allow(''),
  commissionRate:  Joi.number().min(0).max(0.5).optional(),
});

const updateSubOrderStatusSchema = Joi.object({
  status: Joi.string()
    .valid(...Object.values(ORDER_STATUS))
    .optional(),
  trackingNumber: Joi.string().trim().min(5).max(100).optional(),
  location:       Joi.string().trim().max(120).optional().allow(''),
  description:    Joi.string().trim().max(300).optional().allow(''),
})
  .min(1)
  .messages({
    'object.min': 'Provide status or trackingNumber to update.',
  });

const requestPayoutSchema = Joi.object({
  amount: Joi.number().positive().min(1).max(100_000).precision(2).required(),
  destination: Joi.string()
    .valid(...Object.values(PAYOUT_DESTINATION))
    .optional()
    .default(PAYOUT_DESTINATION.STRIPE_CONNECT),
  notes: Joi.string().trim().max(500).optional().allow(''),
});

const processPayoutSchema = Joi.object({
  action:    Joi.string().valid('approve', 'reject').required(),
  adminNote: Joi.string().trim().max(500).optional().allow(''),
});

module.exports = {
  applySellerSchema,
  updateSellerProfileSchema,
  verifySellerSchema,
  updateSubOrderStatusSchema,
  requestPayoutSchema,
  processPayoutSchema,
};
