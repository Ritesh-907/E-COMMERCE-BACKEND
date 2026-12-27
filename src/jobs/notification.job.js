'use strict';

/**
 * jobs/notification.job.js — Async Notification Fan-Out Queue (BullMQ)
 * =====================================================================
 * Fans out in-app/realtime notifications to many users asynchronously
 * with progress tracking and retry handling.
 */

const { Queue, Worker } = require('bullmq');
const {
  getBullMQConnectionOptions,
  getQueuePrefix,
  getTunedWorkerOptions,
} = require('../config/bullmq');
const { moveToDeadLetterQueue } = require('./dlq.job');
const logger = require('../utils/logger');

const queuePrefix = getQueuePrefix();
let notificationQueue = null;
let notificationWorker = null;

if (process.env.NODE_ENV !== 'test') {
  notificationQueue = new Queue('notification-queue', {
    connection: getBullMQConnectionOptions(),
    prefix: queuePrefix,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 1000 },
    },
  });
}

function startNotificationWorker() {
  if (notificationWorker || process.env.NODE_ENV === 'test') return notificationWorker;

  const notificationService = require('../services/notification.service');

  notificationWorker = new Worker(
    'notification-queue',
    async (job) => {
      const { userIds = [], type, title, message, link, metadata, force = false } = job.data;
      const total = userIds.length;
      let sent = 0;

      await job.log(`Fanning out "${type}" notification to ${total} user(s)`);
      for (const userId of userIds) {
        await notificationService.createNotification({
          userId,
          type,
          title,
          message,
          link,
          metadata,
          force,
        });
        sent += 1;
        if (total > 0 && (sent % 10 === 0 || sent === total)) {
          await job.updateProgress(Math.round((sent / total) * 100));
        }
      }

      return { total, sent };
    },
    getTunedWorkerOptions({
      concurrency: 5,
      limiter: { max: 50, duration: 1000 },
    })
  );

  notificationWorker.on('failed', async (job, err) => {
    logger.error('Notification fan-out job failed (BullMQ)', {
      jobId: job?.id,
      type: job?.data?.type,
      error: err.message,
    });
    const maxAttempts = job?.opts?.attempts || 1;
    if (job && job.attemptsMade >= maxAttempts) {
      await moveToDeadLetterQueue({ originalQueue: 'notification-queue', job, error: err });
    }
  });

  notificationWorker.on('error', (err) => {
    logger.error('Notification worker connection error', { error: err.message });
  });

  return notificationWorker;
}

async function addNotificationFanOutJob(payload, opts = {}) {
  if (!notificationQueue || process.env.NODE_ENV === 'test') return null;
  return notificationQueue.add('fanOut', payload, opts);
}

async function closeNotificationJob() {
  if (notificationWorker) {
    await notificationWorker.close();
    notificationWorker = null;
  }
  if (notificationQueue) {
    await notificationQueue.close();
  }
}

module.exports = {
  notificationQueue,
  notificationWorker,
  startNotificationWorker,
  addNotificationFanOutJob,
  closeNotificationJob,
};
