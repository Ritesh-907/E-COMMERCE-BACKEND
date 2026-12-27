'use strict';

/**
 * jobs/scheduler.job.js — BullMQ Job Schedulers (Replaces node-cron)
 * =====================================================================
 * Registers all recurring maintenance, inventory, analytics, abandoned-cart,
 * and subscription jobs idempotently using BullMQ `upsertJobScheduler`.
 * Controlled by `USE_BULLMQ_SCHEDULERS` (default: true).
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
let schedulerQueue = null;
let schedulerWorker = null;

if (process.env.NODE_ENV !== 'test') {
  schedulerQueue = new Queue('scheduler-queue', {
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

const SCHEDULER_DEFINITIONS = [
  {
    id: 'cleanup:tokens',
    pattern: '0 0 * * *',
    description: 'Delete expired refresh tokens (daily @ 00:00 UTC)',
    run: () => require('./cleanup.job').deleteExpiredTokens(),
  },
  {
    id: 'cleanup:notifications',
    pattern: '0 2 * * 0',
    description: 'Delete old read notifications (weekly Sunday @ 02:00 UTC)',
    run: () => require('./cleanup.job').deleteOldNotifications(),
  },
  {
    id: 'cleanup:abandoned-orders',
    pattern: '0 */6 * * *',
    description: 'Cancel abandoned unpaid card orders (every 6 hours)',
    run: () => require('./cleanup.job').cancelAbandonedOrders(),
  },
  {
    id: 'cleanup:expired-reservations',
    pattern: '*/5 * * * *',
    description: 'Release expired checkout stock reservations (every 5 minutes)',
    run: () => require('../services/reservation.service').releaseExpiredReservations(),
  },
  {
    id: 'inventory:low-stock',
    pattern: '0 9 * * *',
    description: 'Check low-stock products and alert admins (daily @ 09:00 UTC)',
    run: () => require('./inventory.job').checkLowStock(),
  },
  {
    id: 'analytics:refresh',
    pattern: '0 * * * *',
    description: 'Refresh dashboard analytics cache in Redis (hourly)',
    run: () => require('./analytics.job').refreshAnalyticsCache(),
  },
  {
    id: 'abandoned-cart:recover',
    pattern: '*/30 * * * *',
    description: 'Send abandoned cart recovery reminders (every 30 minutes)',
    run: () => require('./abandonedCart.job').processAbandonedCarts(),
  },
  {
    id: 'subscription:renewals',
    pattern: '0 * * * *',
    description: 'Process due auto-reorder subscriptions (hourly)',
    run: () => require('../services/subscription.service').processDueSubscriptions(),
  },
];

const TASK_MAP = Object.fromEntries(SCHEDULER_DEFINITIONS.map((d) => [d.id, d]));

function startSchedulerWorker() {
  if (schedulerWorker || process.env.NODE_ENV === 'test') return schedulerWorker;

  schedulerWorker = new Worker(
    'scheduler-queue',
    async (job) => {
      const taskId = job.data?.task || job.name;
      const def = TASK_MAP[taskId];
      if (!def) {
        throw new UnrecoverableError(`Unknown scheduled task: "${taskId}"`);
      }

      await job.updateProgress(10);
      await job.log(`Running scheduled task ${taskId}`);
      const result = await def.run();
      await job.updateProgress(100);
      await job.log(`Completed scheduled task ${taskId}`);
      return result ?? { ok: true };
    },
    getTunedWorkerOptions({ concurrency: 2 })
  );

  schedulerWorker.on('completed', (job) => {
    logger.info('Scheduled job completed (BullMQ)', {
      jobId: job.id,
      task: job.data?.task || job.name,
    });
  });

  schedulerWorker.on('failed', async (job, err) => {
    logger.error('Scheduled job failed (BullMQ)', {
      jobId: job?.id,
      task: job?.data?.task || job?.name,
      error: err.message,
    });
    const maxAttempts = job?.opts?.attempts || 1;
    if (job && (err instanceof UnrecoverableError || job.attemptsMade >= maxAttempts)) {
      await moveToDeadLetterQueue({ originalQueue: 'scheduler-queue', job, error: err });
    }
  });

  schedulerWorker.on('error', (err) => {
    logger.error('Scheduler worker connection error', { error: err.message });
  });

  return schedulerWorker;
}

async function initBullMQSchedulers() {
  if (!schedulerQueue || process.env.NODE_ENV === 'test') return;

  startSchedulerWorker();

  await Promise.all(
    SCHEDULER_DEFINITIONS.map((def) =>
      schedulerQueue.upsertJobScheduler(
        def.id,
        { pattern: def.pattern, tz: 'UTC' },
        {
          name: def.id,
          data: { task: def.id },
        }
      )
    )
  );

  logger.info('BullMQ job schedulers registered idempotently', {
    count: SCHEDULER_DEFINITIONS.length,
    schedulers: SCHEDULER_DEFINITIONS.map((d) => `${d.id} (${d.pattern})`),
  });
}

async function closeSchedulerJob() {
  if (schedulerWorker) {
    await schedulerWorker.close();
    schedulerWorker = null;
  }
  if (schedulerQueue) {
    await schedulerQueue.close();
  }
}

module.exports = {
  schedulerQueue,
  schedulerWorker,
  SCHEDULER_DEFINITIONS,
  startSchedulerWorker,
  initBullMQSchedulers,
  closeSchedulerJob,
};
