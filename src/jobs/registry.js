'use strict';

/**
 * jobs/registry.js — Central BullMQ Queue Registry
 * =================================================
 * Single source of truth for all BullMQ queues and workers.
 * Adding a new queue here automatically registers it with Bull Board,
 * the admin REST API (`/api/v1/queues`), and graceful shutdown.
 */

const { emailQueue, closeEmailJob, initEmailJob } = require('./email.job');
const { webhookQueue, closeWebhookJob, startWebhookWorker } = require('./webhook.job');
const { deadLetterQueue, closeDeadLetterQueue } = require('./dlq.job');
const { schedulerQueue, closeSchedulerJob } = require('./scheduler.job');
const {
  stripeWebhookQueue,
  closeStripeWebhookJob,
  startStripeWebhookWorker,
} = require('./stripeWebhook.job');
const { bulkQueue, closeBulkJob, startBulkWorker } = require('./bulk.job');
const {
  notificationQueue,
  closeNotificationJob,
  startNotificationWorker,
} = require('./notification.job');

const QUEUE_ENTRIES = [
  { name: 'email-queue', getQueue: () => emailQueue, close: closeEmailJob },
  { name: 'webhook-queue', getQueue: () => webhookQueue, close: closeWebhookJob },
  { name: 'scheduler-queue', getQueue: () => schedulerQueue, close: closeSchedulerJob },
  { name: 'stripe-webhook-queue', getQueue: () => stripeWebhookQueue, close: closeStripeWebhookJob },
  { name: 'bulk-queue', getQueue: () => bulkQueue, close: closeBulkJob },
  { name: 'notification-queue', getQueue: () => notificationQueue, close: closeNotificationJob },
  { name: 'dead-letter-queue', getQueue: () => deadLetterQueue, close: closeDeadLetterQueue },
];

function getQueueMap() {
  return Object.fromEntries(QUEUE_ENTRIES.map((e) => [e.name, e.getQueue]));
}

function getRegisteredQueues() {
  return QUEUE_ENTRIES.map((e) => ({ name: e.name, queue: e.getQueue() }));
}

function startQueueWorkers() {
  initEmailJob();
  startWebhookWorker();
  startStripeWebhookWorker();
  startBulkWorker();
  startNotificationWorker();
}

async function closeAllQueuesAndWorkers() {
  await Promise.allSettled(QUEUE_ENTRIES.map((e) => e.close()));
}

module.exports = {
  QUEUE_ENTRIES,
  getQueueMap,
  getRegisteredQueues,
  startQueueWorkers,
  closeAllQueuesAndWorkers,
};
