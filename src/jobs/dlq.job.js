'use strict';

/**
 * jobs/dlq.job.js — Dead-Letter Queue (DLQ)
 * ==========================================
 * Stores permanently failed or retry-exhausted jobs from any BullMQ queue
 * so administrators can inspect full failure context and replay them.
 */

const { Queue } = require('bullmq');
const { getBullMQConnectionOptions, getQueuePrefix } = require('../config/bullmq');
const logger = require('../utils/logger');

let deadLetterQueue = null;

if (process.env.NODE_ENV !== 'test') {
  deadLetterQueue = new Queue('dead-letter-queue', {
    connection: getBullMQConnectionOptions(),
    prefix: getQueuePrefix(),
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: false,
      removeOnFail: false,
    },
  });
}

/**
 * Move an exhausted or unrecoverable job into `dead-letter-queue`.
 */
async function moveToDeadLetterQueue({ originalQueue, job, error }) {
  if (!deadLetterQueue || !job) return null;

  const payload = {
    originalQueue,
    originalJobId: job.id,
    originalJobName: job.name,
    data: job.data || {},
    failedReason: error?.message || job.failedReason || 'Unknown failure',
    stacktrace: Array.isArray(job.stacktrace) ? job.stacktrace : [],
    attemptsMade: job.attemptsMade || 0,
    failedAt: new Date().toISOString(),
  };

  try {
    const dlqJob = await deadLetterQueue.add(
      `dlq:${originalQueue}:${job.name}`,
      payload,
      {
        jobId: `dlq-${originalQueue}-${job.id}-${Date.now()}`,
      }
    );
    logger.warn('Moved exhausted job to dead-letter-queue', {
      originalQueue,
      originalJobId: job.id,
      dlqJobId: dlqJob.id,
      failedReason: payload.failedReason,
    });
    return dlqJob;
  } catch (dlqErr) {
    logger.error('Failed to move job to dead-letter-queue', {
      originalQueue,
      originalJobId: job.id,
      error: dlqErr.message,
    });
    return null;
  }
}

async function closeDeadLetterQueue() {
  if (deadLetterQueue) {
    await deadLetterQueue.close();
  }
}

module.exports = {
  deadLetterQueue,
  moveToDeadLetterQueue,
  closeDeadLetterQueue,
};
