'use strict';

/**
 * validators/ticket.validator.js — Support Ticket & Dispute Schemas
 * ===================================================================
 */

const Joi = require('joi');

const objectId = Joi.string().hex().length(24);

const createTicketSchema = Joi.object({
  orderId:  objectId.optional().allow(null),
  category: Joi.string()
    .valid('order_issue', 'payment_dispute', 'shipping', 'product_question', 'account', 'other')
    .optional()
    .default('order_issue'),
  priority: Joi.string()
    .valid('low', 'medium', 'high', 'urgent')
    .optional()
    .default('medium'),
  subject: Joi.string().trim().min(4).max(200).required(),
  message: Joi.string().trim().min(5).max(2000).required(),
});

const replyTicketSchema = Joi.object({
  message: Joi.string().trim().min(1).max(2000).required(),
});

const updateTicketStatusSchema = Joi.object({
  status: Joi.string()
    .valid('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')
    .optional(),
  priority:       Joi.string().valid('low', 'medium', 'high', 'urgent').optional(),
  assignedTo:     objectId.optional().allow(null),
  resolutionNote: Joi.string().trim().max(1000).optional().allow(''),
})
  .min(1)
  .messages({ 'object.min': 'Provide at least one field to update.' });

module.exports = {
  createTicketSchema,
  replyTicketSchema,
  updateTicketStatusSchema,
};
