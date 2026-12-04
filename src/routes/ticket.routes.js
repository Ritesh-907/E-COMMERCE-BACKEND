'use strict';

/**
 * routes/ticket.routes.js — Support Tickets & Disputes Routes
 * =============================================================
 * Base path (mounted in index.js): /api/v1/tickets
 */

const express = require('express');

const ticketController = require('../controllers/ticket.controller');
const { protect }      = require('../middleware/auth.middleware');
const { validate }     = require('../middleware/validate.middleware');
const {
  createTicketSchema,
  replyTicketSchema,
  updateTicketStatusSchema,
} = require('../validators/ticket.validator');

const router = express.Router();

router.use(protect);

router
  .route('/')
  .get(ticketController.getTickets)
  .post(validate(createTicketSchema), ticketController.createTicket);

router.get('/:id', ticketController.getTicketById);

router.post(
  '/:id/messages',
  validate(replyTicketSchema),
  ticketController.replyToTicket
);

router.patch(
  '/:id/status',
  validate(updateTicketStatusSchema),
  ticketController.updateTicketStatus
);

module.exports = router;
