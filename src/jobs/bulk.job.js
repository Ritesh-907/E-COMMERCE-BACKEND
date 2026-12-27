'use strict';

/**
 * jobs/bulk.job.js — Async Bulk Import/Export Queue (BullMQ)
 * ============================================================
 * Offloads large product imports and catalog/order exports when queued
 * asynchronously (`?async=true`), keeping HTTP requests responsive.
 */

const { Queue, Worker, UnrecoverableError } = require('bullmq');
const {
  getBullMQConnectionOptions,
  getQueuePrefix,
  getTunedWorkerOptions,
} = require('../config/bullmq');
const { moveToDeadLetterQueue } = require('./dlq.job');
const logger = require('../utils/logger');

const queuePrefix = getQueuePrefix();
let bulkQueue = null;
let bulkWorker = null;

if (process.env.NODE_ENV !== 'test') {
  bulkQueue = new Queue('bulk-queue', {
    connection: getBullMQConnectionOptions(),
    prefix: queuePrefix,
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 500 },
    },
  });
}

function startBulkWorker() {
  if (bulkWorker || process.env.NODE_ENV === 'test') return bulkWorker;

  const bulkService = require('../services/bulk.service');
  const User = require('../models/User');

  bulkWorker = new Worker(
    'bulk-queue',
    async (job) => {
      const { action, rows, userId, query } = job.data;
      await job.updateProgress(10);
      await job.log(`Starting bulk job action=${action}`);

      const user = userId ? await User.findById(userId).lean() : null;
      if (!user) {
        throw new UnrecoverableError(`Bulk job user "${userId}" not found`);
      }

      if (action === 'importProducts') {
        const summary = await bulkService.importProducts(rows, user);
        await job.updateProgress(100);
        await job.log(`Imported ${summary.createdCount || 0} created, ${summary.updatedCount || 0} updated`);
        return summary;
      }

      if (action === 'exportProducts') {
        const result = await bulkService.exportProducts(user, query || {});
        await job.updateProgress(100);
        return { format: result.format, count: Array.isArray(result.data) ? result.data.length : result.data?.length || 0 };
      }

      if (action === 'exportOrders') {
        const result = await bulkService.exportOrders(user, query || {});
        await job.updateProgress(100);
        return { format: result.format, count: Array.isArray(result.data) ? result.data.length : result.data?.length || 0 };
      }

      throw new UnrecoverableError(`Unknown bulk action: "${action}"`);
    },
    getTunedWorkerOptions({ concurrency: 2 })
  );

  bulkWorker.on('failed', async (job, err) => {
    logger.error('Bulk job failed (BullMQ)', {
      jobId: job?.id,
      action: job?.data?.action,
      error: err.message,
    });
    const maxAttempts = job?.opts?.attempts || 1;
    if (job && (err instanceof UnrecoverableError || job.attemptsMade >= maxAttempts)) {
      await moveToDeadLetterQueue({ originalQueue: 'bulk-queue', job, error: err });
    }
  });

  bulkWorker.on('error', (err) => {
    logger.error('Bulk worker connection error', { error: err.message });
  });

  return bulkWorker;
}

async function addBulkJob({ action, rows, userId, query }) {
  if (!bulkQueue || process.env.NODE_ENV === 'test') return null;
  return bulkQueue.add(action, { action, rows, userId, query });
}

async function closeBulkJob() {
  if (bulkWorker) {
    await bulkWorker.close();
    bulkWorker = null;
  }
  if (bulkQueue) {
    await bulkQueue.close();
  }
}

module.exports = {
  bulkQueue,
  bulkWorker,
  startBulkWorker,
  addBulkJob,
  closeBulkJob,
};
