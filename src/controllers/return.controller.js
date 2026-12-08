'use strict';

/**
 * controllers/return.controller.js — Return & Refund Lifecycle
 * ==============================================================
 * Handles customer return requests, admin approvals, stock restoration,
 * and automated Stripe refund processing.
 */

const Return = require('../models/Return');
const Order = require('../models/Order');
const paymentService = require('../services/payment.service');
const orderService = require('../services/order.service');
const walletService = require('../services/wallet.service');
const loyaltyService = require('../services/loyalty.service');
const { PAYMENT_METHOD, WALLET_TX_SOURCE } = require('../utils/enums');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { successResponse, createdResponse } = require('../utils/response');
const logger = require('../utils/logger');
const eventBus = require('../events/eventBus');

/**
 * POST /api/v1/orders/:orderId/returns
 * Customer initiates a return request for one or more items from an order.
 */
exports.createReturn = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { items, customerNote } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new AppError('At least one item must be specified for return.', 400);
  }

  const order = await Order.findById(orderId);
  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  // Check ownership
  const isOwner = order.user.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin' || req.user.role === 'super-admin';
  if (!isOwner && !isAdmin) {
    throw new AppError('Not authorized to request return for this order.', 403);
  }

  // Validate eligible order status
  const ELIGIBLE_STATUSES = ['delivered', 'completed', 'paid', 'shipped'];
  if (!ELIGIBLE_STATUSES.includes(order.orderStatus)) {
    throw new AppError(
      `Cannot request a return for an order with status "${order.orderStatus}". Order must be delivered or completed.`,
      400
    );
  }

  // Validate each return item against order items
  let totalRefund = 0;
  const returnItems = [];

  for (const item of items) {
    const orderItem = order.items.find(
      (oi) => oi.product.toString() === item.productId || (oi._id && oi._id.toString() === item.orderItemId)
    );

    if (!orderItem) {
      throw new AppError(`Item with ID ${item.productId || item.orderItemId} was not part of this order.`, 400);
    }

    const returnQty = Number(item.quantity) || 1;
    if (returnQty > orderItem.quantity) {
      throw new AppError(
        `Cannot return ${returnQty} of "${orderItem.name}". Only ${orderItem.quantity} were purchased.`,
        400
      );
    }

    const itemSubtotal = Math.round(orderItem.price * returnQty * 100) / 100;
    totalRefund += itemSubtotal;

    returnItems.push({
      product:   orderItem.product,
      variantId: orderItem.variantId || null,
      name:      orderItem.name,
      quantity:  returnQty,
      price:     orderItem.price,
      subtotal:  itemSubtotal,
      reason:    item.reason || 'other',
    });
  }

  const returnDoc = await Return.create({
    order:        order._id,
    user:         req.user._id,
    items:        returnItems,
    refundAmount: Math.round(totalRefund * 100) / 100,
    customerNote: customerNote || '',
    status:       'requested',
  });

  logger.info('Return request created', {
    returnNumber: returnDoc.returnNumber,
    orderId:      order._id,
    userId:       req.user._id,
    refundAmount: returnDoc.refundAmount,
  });

  eventBus.emit('return.requested', {
    returnId: returnDoc._id,
    orderId:  order._id,
    user:     req.user,
  });

  createdResponse(res, { return: returnDoc }, 'Return request submitted successfully.');
});

/**
 * GET /api/v1/returns
 * List returns. Admins see all; customers see their own.
 */
exports.getReturns = asyncHandler(async (req, res) => {
  const isAdmin = req.user.role === 'admin' || req.user.role === 'super-admin';
  const filter = isAdmin ? {} : { user: req.user._id };

  if (req.query.status) {
    filter.status = req.query.status;
  }
  if (req.query.orderId) {
    filter.order = req.query.orderId;
  }

  const returns = await Return.find(filter)
    .populate('order', 'orderNumber totalPrice orderStatus')
    .populate('user', 'name email')
    .sort('-createdAt')
    .lean();

  successResponse(res, { returns, count: returns.length });
});

/**
 * GET /api/v1/returns/:id
 * Retrieve detail of a single return.
 */
exports.getReturnById = asyncHandler(async (req, res) => {
  const returnDoc = await Return.findById(req.params.id)
    .populate('order')
    .populate('user', 'name email');

  if (!returnDoc) {
    throw new AppError('Return request not found.', 404);
  }

  const isOwner = returnDoc.user._id.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin' || req.user.role === 'super-admin';
  if (!isOwner && !isAdmin) {
    throw new AppError('Not authorized to access this return record.', 403);
  }

  successResponse(res, { return: returnDoc });
});

/**
 * PATCH /api/v1/returns/:id/status
 * Admin updates RMA status (approved, rejected, items_received, cancelled).
 */
exports.updateReturnStatus = asyncHandler(async (req, res) => {
  const { status, adminNote } = req.body;

  const validStatuses = ['approved', 'rejected', 'items_received', 'cancelled'];
  if (!validStatuses.includes(status)) {
    throw new AppError(`Invalid status. Must be one of: ${validStatuses.join(', ')}`, 400);
  }

  const returnDoc = await Return.findById(req.params.id);
  if (!returnDoc) {
    throw new AppError('Return request not found.', 404);
  }

  if (returnDoc.status === 'refunded') {
    throw new AppError('Cannot alter status of an already refunded return.', 400);
  }

  returnDoc.status = status;
  if (adminNote) returnDoc.adminNote = adminNote;
  await returnDoc.save();

  logger.info('Return status updated', {
    returnId: returnDoc._id,
    newStatus: status,
    adminId:   req.user._id,
  });

  successResponse(res, { return: returnDoc }, `Return status updated to ${status}.`);
});

/**
 * POST /api/v1/returns/:id/refund
 * Admin processes financial refund (via Stripe when applicable) and restores inventory.
 */
exports.processRefund = asyncHandler(async (req, res) => {
  const returnDoc = await Return.findById(req.params.id).populate('order');
  if (!returnDoc) {
    throw new AppError('Return request not found.', 404);
  }

  if (returnDoc.status === 'refunded') {
    throw new AppError('This return has already been refunded.', 400);
  }

  const storeAccountService = require('../services/storeAccount.service');
  await storeAccountService.fundAdminIssuance({
    fundingAccount: 'refunds',
    amount: returnDoc.refundAmount,
    source: 'return_refund',
    referenceId: returnDoc._id.toString(),
    description: `Refund for return ${returnDoc.returnNumber}`,
    performedBy: req.user._id,
  });

  const order = returnDoc.order;
  const refundTo = req.body.refundTo;
  const shouldRefundToWallet =
    refundTo === 'wallet' ||
    (refundTo !== 'original_payment' && order.paymentMethod === PAYMENT_METHOD.WALLET);

  let stripeRefund = null;
  let walletTransaction = null;

  if (shouldRefundToWallet) {
    const result = await walletService.creditWallet({
      userId:      order.user,
      amount:      returnDoc.refundAmount,
      source:      WALLET_TX_SOURCE.RETURN_REFUND,
      description: `Store credit refund for return ${returnDoc.returnNumber}`,
      referenceId: returnDoc._id.toString(),
      performedBy: req.user._id,
    });
    walletTransaction = result.transaction;
    returnDoc.refundDestination = 'wallet';
  } else if (order.paymentResult && order.paymentResult.id) {
    // If order was paid via Stripe PaymentIntent, trigger automated refund
    try {
      stripeRefund = await paymentService.refundPayment(
        order.paymentResult.id,
        returnDoc.refundAmount
      );
      returnDoc.stripeRefundId = stripeRefund.id;
      returnDoc.refundDestination = 'original_payment';
    } catch (err) {
      logger.error('Stripe refund failed during return processing', {
        returnId: returnDoc._id,
        error:    err.message,
      });
      // Allow fallback / proceed if user handles manually or in mock environment
      if (process.env.NODE_ENV === 'production') {
        throw new AppError(`Stripe refund failed: ${err.message}`, 502);
      }
    }
  }

  // 1. Restore product inventory
  await orderService.restoreStock(returnDoc.items);

  // 2. Mark return as refunded
  returnDoc.status = 'refunded';
  returnDoc.refundedAt = new Date();
  if (req.body.adminNote) returnDoc.adminNote = req.body.adminNote;
  await returnDoc.save();

  // Claw back loyalty points proportional to refund
  await loyaltyService
    .clawbackPointsForRefund(order.user, returnDoc.refundAmount, returnDoc._id)
    .catch(() => {});

  logger.info('Return refund processed successfully', {
    returnId:          returnDoc._id,
    refundAmount:      returnDoc.refundAmount,
    refundDestination: returnDoc.refundDestination,
    stripeRefundId:    returnDoc.stripeRefundId,
  });

  eventBus.emit('order.refunded', {
    returnId: returnDoc._id,
    orderId:  order._id,
    amount:   returnDoc.refundAmount,
  });

  successResponse(
    res,
    {
      return: returnDoc,
      stripeRefund,
      walletTransaction,
    },
    'Refund processed and stock restored successfully.'
  );
});
