"use strict";

/**
 * controllers/payment.controller.js — Stripe Payment Handling
 * =============================================================
 * IMPORTANT:
 *  - createPaymentIntent and refundPayment use asyncHandler (JSON body)
 *  - handleWebhook does NOT use asyncHandler and uses raw body (express.raw)
 *    mounted BEFORE express.json in app.js
 */

const mongoose = require("mongoose");
const Order = require("../models/Order");
const paymentService = require("../services/payment.service");
const walletService = require("../services/wallet.service");
const marketplaceService = require("../services/marketplace.service");
const { WALLET_TX_SOURCE } = require("../utils/enums");
const { addStripeWebhookJob } = require("../jobs/stripeWebhook.job");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const { successResponse } = require("../utils/response");
const logger = require("../utils/logger");

// Lazy-load order event emitter to avoid circular deps at startup
const getOrderEmitter = () => require("../events/order.events");

// ── createPaymentIntent ───────────────────────────────────────────────────────

exports.createPaymentIntent = asyncHandler(async (req, res) => {
  const { orderId } = req.body;

  if (!mongoose.isValidObjectId(orderId)) {
    throw new AppError("Invalid order ID.", 400);
  }

  // Always fetch the authoritative amount from DB — never trust client input
  const order = await Order.findOne({ _id: orderId, user: req.user._id });

  if (!order) throw new AppError("Order not found.", 404);

  if (order.isPaid) {
    throw new AppError("This order has already been paid.", 400);
  }

  if (order.orderStatus === "cancelled") {
    throw new AppError("Cannot process payment for a cancelled order.", 400);
  }

  const { clientSecret, paymentIntentId } =
    await paymentService.createPaymentIntent(order.totalPrice, "inr", {
      orderId: order._id.toString(),
      userId: req.user._id.toString(),
      orderNum: order.orderNumber,
      email_address:req.user.email
    });

  // Store the intent ID on the order so we can reference it in the webhook
  order.paymentResult = { id: paymentIntentId };
  await order.save({ validateBeforeSave: false });

  successResponse(res, { clientSecret, paymentIntentId, orderId: order._id });
});

// ── handleWebhook ─────────────────────────────────────────────────────────────
// !! Mounted with express.raw() — raw Buffer body, NOT parsed JSON !!
// !! Must respond 200 quickly — Stripe retries if no 200 within 30 s !!

exports.handleWebhook = async (req, res) => {
  const signature = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  // console.log("sign", signature);
  let event;

  try {
    event = paymentService.constructWebhookEvent(
      req.body,
      signature,
      webhookSecret,
    );
  } catch (err) {
    logger.error("Stripe webhook signature verification failed", {
      error: err.message,
    });
    return res.status(400).json({ error: `Webhook error: ${err.message}` });
  }

  logger.info("Stripe webhook received", { type: event.type, id: event.id });

  // Respond immediately — process asynchronously via BullMQ (with setImmediate fallback)
  res.status(200).json({ received: true });

  addStripeWebhookJob(event).catch((err) => {
    logger.error("Failed to enqueue Stripe webhook event", {
      eventType: event.type,
      eventId: event.id,
      error: err.message,
    });
  });
};

// ── refundPayment (admin) ─────────────────────────────────────────────────────

exports.refundPayment = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) {
    throw new AppError("Invalid order ID.", 400);
  }

  const order = await Order.findById(req.params.orderId);
  if (!order) throw new AppError("Order not found.", 404);

  if (!order.isPaid) {
    throw new AppError(
      "This order has not been paid — nothing to refund.",
      400,
    );
  }

  if (order.paymentStatus === "refunded") {
    throw new AppError("This order has already been refunded.", 400);
  }

  if (!order.paymentResult?.id) {
    throw new AppError("No payment record found for this order.", 400);
  }

  // Partial refund if amount provided; full refund otherwise
  const refundAmount = req.body.amount
    ? parseFloat(req.body.amount)
    : undefined;

  const refund = await paymentService.refundPayment(
    order.paymentResult.id,
    refundAmount,
  );

  order.paymentStatus = "refunded";
  await order.save({ validateBeforeSave: false });

  logger.info("Manual refund issued by admin", {
    orderId: order._id,
    adminId: req.user._id,
    refundId: refund.id,
    amount: refundAmount || "full",
  });

  successResponse(res, { refund }, "Refund issued successfully.");
});
