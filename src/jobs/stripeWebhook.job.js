'use strict';

/**
 * jobs/stripeWebhook.job.js — Async Stripe Webhook Processing Queue (BullMQ)
 * ===========================================================================
 * Acknowledges Stripe webhooks immediately in payment.controller.js and
 * processes payment/refund events durably with idempotent jobId `stripe-{event.id}`.
 */

const { Queue, Worker } = require('bullmq');
const Order = require('../models/Order');
const walletService = require('../services/wallet.service');
const marketplaceService = require('../services/marketplace.service');
const { WALLET_TX_SOURCE } = require('../utils/constants');
const {
  getBullMQConnectionOptions,
  getQueuePrefix,
  getTunedWorkerOptions,
} = require('../config/bullmq');
const { moveToDeadLetterQueue } = require('./dlq.job');
const logger = require('../utils/logger');

const getOrderEmitter = () => require('../events/order.events');
const queuePrefix = getQueuePrefix();

let stripeWebhookQueue = null;
let stripeWebhookWorker = null;

if (process.env.NODE_ENV !== 'test') {
  stripeWebhookQueue = new Queue('stripe-webhook-queue', {
    connection: getBullMQConnectionOptions(),
    prefix: queuePrefix,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 2000 },
    },
  });
}

async function processStripeEvent(event) {
  const data = event?.data?.object || {};
  const meta = data.metadata || {};
  const orderId = meta.orderId;

  switch (event.type) {
    case 'payment_intent.succeeded': {
      if (meta.purpose === 'wallet_topup' && meta.userId) {
        const topupAmount = (data.amount_received || data.amount || 0) / 100;
        if (topupAmount > 0) {
          await walletService.creditWallet({
            userId: meta.userId,
            amount: topupAmount,
            source: WALLET_TX_SOURCE.TOPUP,
            description: 'Wallet top-up via Stripe',
            referenceId: data.id,
          });
          logger.info('Wallet credited via Stripe webhook', {
            userId: meta.userId,
            amount: topupAmount,
            paymentIntentId: data.id,
          });
        }
        return { handled: true, purpose: 'wallet_topup' };
      }

      if (!orderId) return { handled: false, reason: 'missing orderId' };

      const order = await Order.findByIdAndUpdate(
        orderId,
        {
          isPaid: true,
          paidAt: new Date(),
          paymentStatus: 'paid',
          orderStatus: 'processing',
          paymentResult: {
            id: data.id,
            status: data.status,
            update_time: new Date().toISOString(),
            email_address: meta.email_address || '',
          },
        },
        { new: true }
      );

      if (order) {
        await marketplaceService.syncSubOrdersOnOrderPaid(order._id);
        getOrderEmitter().emit('order.paid', { order });
        logger.info('Order marked as paid via webhook', { orderId });
      }
      return { handled: Boolean(order), orderId };
    }

    case 'payment_intent.payment_failed': {
      if (!orderId) return { handled: false, reason: 'missing orderId' };
      await Order.findByIdAndUpdate(orderId, { paymentStatus: 'failed' });
      logger.warn('Payment failed', {
        orderId,
        reason: data.last_payment_error?.message,
      });
      return { handled: true, orderId, paymentStatus: 'failed' };
    }

    case 'charge.refunded': {
      const paymentIntentId = data.payment_intent;
      if (!paymentIntentId) return { handled: false, reason: 'missing payment_intent' };

      const order = await Order.findOneAndUpdate(
        { 'paymentResult.id': paymentIntentId },
        { paymentStatus: 'refunded' },
        { new: true }
      );

      if (order) {
        logger.info('Order marked as refunded via webhook', { orderId: order._id });
      }
      return { handled: Boolean(order), paymentIntentId };
    }

    default:
      logger.debug('Unhandled Stripe event type', { type: event.type });
      return { handled: false, ignored: true, type: event.type };
  }
}

function startStripeWebhookWorker() {
  if (stripeWebhookWorker || process.env.NODE_ENV === 'test') return stripeWebhookWorker;

  stripeWebhookWorker = new Worker(
    'stripe-webhook-queue',
    async (job) => {
      const { event } = job.data;
      await job.updateProgress(10);
      await job.log(`Processing Stripe event ${event?.type} (${event?.id})`);
      const result = await processStripeEvent(event);
      await job.updateProgress(100);
      return result;
    },
    getTunedWorkerOptions({ concurrency: 5 })
  );

  stripeWebhookWorker.on('failed', async (job, err) => {
    logger.error('Stripe webhook job failed (BullMQ)', {
      jobId: job?.id,
      eventType: job?.data?.event?.type,
      error: err.message,
    });
    const maxAttempts = job?.opts?.attempts || 1;
    if (job && job.attemptsMade >= maxAttempts) {
      await moveToDeadLetterQueue({ originalQueue: 'stripe-webhook-queue', job, error: err });
    }
  });

  stripeWebhookWorker.on('error', (err) => {
    logger.error('Stripe webhook worker connection error', { error: err.message });
  });

  return stripeWebhookWorker;
}

async function addStripeWebhookJob(event) {
  if (!stripeWebhookQueue || process.env.NODE_ENV === 'test') {
    setImmediate(() => {
      processStripeEvent(event).catch((err) => {
        logger.error('Stripe webhook fallback processing error', {
          eventId: event?.id,
          error: err.message,
        });
      });
    });
    return null;
  }

  return stripeWebhookQueue.add(
    event.type || 'stripe.event',
    { event },
    { jobId: `stripe-${event.id}` }
  );
}

async function closeStripeWebhookJob() {
  if (stripeWebhookWorker) {
    await stripeWebhookWorker.close();
    stripeWebhookWorker = null;
  }
  if (stripeWebhookQueue) {
    await stripeWebhookQueue.close();
  }
}

module.exports = {
  stripeWebhookQueue,
  stripeWebhookWorker,
  processStripeEvent,
  startStripeWebhookWorker,
  addStripeWebhookJob,
  closeStripeWebhookJob,
};
