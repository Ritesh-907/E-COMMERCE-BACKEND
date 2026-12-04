'use strict';

/**
 * validators/subscription.validator.js — Auto-Reorder Validation Schemas
 * ========================================================================
 */

const Joi = require('joi');
const {
  SUBSCRIPTION_INTERVAL,
  SUBSCRIPTION_STATUS,
  SHIPPING_METHOD,
  PAYMENT_METHOD,
} = require('../utils/enums');
const { shippingAddressSchema } = require('./order.validator');

const objectId = Joi.string().hex().length(24);

const createSubscriptionSchema = Joi.object({
  items: Joi.array()
    .items(
      Joi.object({
        product:   objectId.required(),
        variantId: objectId.optional().allow(null),
        quantity:  Joi.number().integer().min(1).max(100).required(),
      })
    )
    .min(1)
    .max(20)
    .required(),

  shippingAddress: shippingAddressSchema.required(),

  shippingMethod: Joi.string()
    .valid(...Object.values(SHIPPING_METHOD))
    .optional()
    .default(SHIPPING_METHOD.STANDARD),

  paymentMethod: Joi.string()
    .valid(PAYMENT_METHOD.WALLET, PAYMENT_METHOD.COD)
    .optional()
    .default(PAYMENT_METHOD.WALLET),

  interval: Joi.string()
    .valid(...Object.values(SUBSCRIPTION_INTERVAL))
    .required(),
});

const updateSubscriptionSchema = Joi.object({
  status: Joi.string()
    .valid(SUBSCRIPTION_STATUS.ACTIVE, SUBSCRIPTION_STATUS.PAUSED)
    .optional(),
  interval: Joi.string()
    .valid(...Object.values(SUBSCRIPTION_INTERVAL))
    .optional(),
  shippingMethod: Joi.string()
    .valid(...Object.values(SHIPPING_METHOD))
    .optional(),
  paymentMethod: Joi.string()
    .valid(PAYMENT_METHOD.WALLET, PAYMENT_METHOD.COD)
    .optional(),
  shippingAddress: shippingAddressSchema.optional(),
})
  .min(1)
  .messages({
    'object.min': 'Provide at least one field to update.',
  });

module.exports = {
  createSubscriptionSchema,
  updateSubscriptionSchema,
};
