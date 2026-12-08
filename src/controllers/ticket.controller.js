'use strict';

/**
 * controllers/ticket.controller.js — Support Ticket & Dispute Controller
 * ========================================================================
 */

const mongoose            = require('mongoose');
const SupportTicket       = require('../models/SupportTicket');
const Order               = require('../models/Order');
const notificationService = require('../services/notification.service');
const asyncHandler        = require('../utils/asyncHandler');
const AppError            = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');
const { NOTIFICATION_TYPE } = require('../utils/enums');

exports.createTicket = asyncHandler(async (req, res) => {
  const { orderId = null, category, priority, subject, message } = req.body;

  if (orderId) {
    const order = await Order.findById(orderId).select('user');
    if (!order) throw new AppError('Order not found.', 404);
    const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
    if (!isAdmin && order.user.toString() !== req.user._id.toString()) {
      throw new AppError('Not authorized to open a ticket for this order.', 403);
    }
  }

  const ticket = await SupportTicket.create({
    user:     req.user._id,
    order:    orderId,
    category,
    priority,
    subject,
    messages: [
      {
        sender:     req.user._id,
        senderRole: req.user.role,
        message,
      },
    ],
  });

  createdResponse(res, { ticket }, 'Support ticket opened.');
});

exports.getTickets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);

  const filter = isAdmin ? {} : { user: req.user._id };
  if (req.query.status)   filter.status   = req.query.status;
  if (req.query.priority) filter.priority = req.query.priority;
  if (req.query.category) filter.category = req.query.category;

  const [tickets, total] = await Promise.all([
    SupportTicket.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('user', 'name email')
      .populate('order', 'orderNumber totalPrice orderStatus')
      .lean(),
    SupportTicket.countDocuments(filter),
  ]);

  paginatedResponse(res, tickets, buildPaginationMeta(total, page, limit));
});

exports.getTicketById = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid ticket ID.', 400);
  }

  const ticket = await SupportTicket.findById(req.params.id)
    .populate('user', 'name email')
    .populate('order', 'orderNumber totalPrice orderStatus')
    .populate('messages.sender', 'name role');

  if (!ticket) throw new AppError('Support ticket not found.', 404);

  const isOwner = Boolean(
    ticket.user && ticket.user._id.toString() === req.user._id.toString()
  );
  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
  if (!isOwner && !isAdmin) {
    throw new AppError('Not authorized to access this ticket.', 403);
  }

  successResponse(res, { ticket });
});

exports.replyToTicket = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid ticket ID.', 400);
  }

  const ticket = await SupportTicket.findById(req.params.id);
  if (!ticket) throw new AppError('Support ticket not found.', 404);

  const isOwner = ticket.user.toString() === req.user._id.toString();
  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
  if (!isOwner && !isAdmin) {
    throw new AppError('Not authorized to reply to this ticket.', 403);
  }

  if (ticket.status === 'closed') {
    throw new AppError('Cannot reply to a closed ticket.', 400);
  }

  ticket.messages.push({
    sender:     req.user._id,
    senderRole: req.user.role,
    message:    req.body.message,
  });

  if (isAdmin) {
    ticket.status = 'waiting_customer';
  } else if (ticket.status === 'waiting_customer') {
    ticket.status = 'open';
  }

  await ticket.save();

  if (isAdmin && !isOwner) {
    notificationService
      .createNotification({
        userId:   ticket.user,
        type:     NOTIFICATION_TYPE.SYSTEM,
        title:    `Support Reply (${ticket.ticketNumber})`,
        message:  `Support replied to "${ticket.subject}".`,
        link:     `/tickets/${ticket._id}`,
        metadata: { ticketId: ticket._id },
      })
      .catch(() => {});
  }

  successResponse(res, { ticket }, 'Reply posted.');
});

exports.updateTicketStatus = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid ticket ID.', 400);
  }

  const ticket = await SupportTicket.findById(req.params.id);
  if (!ticket) throw new AppError('Support ticket not found.', 404);

  const isOwner = ticket.user.toString() === req.user._id.toString();
  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);

  if (!isAdmin) {
    if (!isOwner || req.body.status !== 'closed') {
      throw new AppError('Only admins can update ticket status or assignment.', 403);
    }
    ticket.status = 'closed';
  } else {
    if (req.body.status)         ticket.status         = req.body.status;
    if (req.body.priority)       ticket.priority       = req.body.priority;
    if (req.body.assignedTo !== undefined) ticket.assignedTo = req.body.assignedTo;
    if (req.body.resolutionNote !== undefined) ticket.resolutionNote = req.body.resolutionNote;
    if (req.body.status === 'resolved' || req.body.status === 'closed') {
      ticket.resolvedAt = ticket.resolvedAt || new Date();
    }
  }

  await ticket.save();

  if (isAdmin && !isOwner) {
    notificationService
      .createNotification({
        userId:   ticket.user,
        type:     NOTIFICATION_TYPE.SYSTEM,
        title:    `Ticket ${ticket.ticketNumber} Updated`,
        message:  `Your support ticket status is now "${ticket.status}".`,
        link:     `/tickets/${ticket._id}`,
        metadata: { ticketId: ticket._id, status: ticket.status },
      })
      .catch(() => {});
  }

  successResponse(res, { ticket }, 'Support ticket updated.');
});
