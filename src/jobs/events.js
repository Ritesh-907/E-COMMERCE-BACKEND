'use strict';

/**
 * jobs/events.js — BullMQ QueueEvents -> Socket.IO `admin:queues` + Alerts
 * =========================================================================
 */

const { QueueEvents } = require('bullmq');
const { getBullMQConnectionOptions, getQueuePrefix } = require('../config/bullmq');
const { getRegisteredQueues } = require('./registry');
const { recordFailureAndCheck, checkQueueHealthAlerts } = require('../services/queueAlert.service');
const logger = require('../utils/logger');

const queueEventsInstances = [];
let alertTimer = null;

function emitToAdminQueues(eventName, payload) {
  try {
    const { getIO } = require('../sockets');
    const io = getIO();
    if (io) {
      io.to('admin:queues').emit(eventName, payload);
    }
  } catch {
    // Socket.IO not initialized
  }
}

async function emitQueueCounts(queueName, queue) {
  if (!queue) return;
  try {
    const counts = await queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused');
    emitToAdminQueues('queue:counts', { queue: queueName, counts, timestamp: Date.now() });
  } catch {
    // Ignore transient errors
  }
}

function initQueueEvents() {
  if (process.env.NODE_ENV === 'test' || queueEventsInstances.length > 0) return;

  const connection = getBullMQConnectionOptions();
  const prefix = getQueuePrefix();
  const queues = getRegisteredQueues();

  for (const { name, queue } of queues) {
    if (!queue) continue;

    const qe = new QueueEvents(name, { connection, prefix });

    qe.on('completed', ({ jobId }) => {
      emitToAdminQueues('queue:event', { queue: name, event: 'completed', jobId, timestamp: Date.now() });
      void emitQueueCounts(name, queue);
    });

    qe.on('failed', ({ jobId, failedReason }) => {
      emitToAdminQueues('queue:event', {
        queue: name,
        event: 'failed',
        jobId,
        failedReason,
        timestamp: Date.now(),
      });
      void emitQueueCounts(name, queue);
      void recordFailureAndCheck(name);
    });

    qe.on('stalled', ({ jobId }) => {
      emitToAdminQueues('queue:event', { queue: name, event: 'stalled', jobId, timestamp: Date.now() });
    });

    qe.on('waiting', ({ jobId }) => {
      emitToAdminQueues('queue:event', { queue: name, event: 'waiting', jobId, timestamp: Date.now() });
    });

    qe.on('error', (err) => {
      logger.warn('QueueEvents error', { queue: name, error: err.message });
    });

    queueEventsInstances.push(qe);
  }

  alertTimer = setInterval(() => {
    void checkQueueHealthAlerts();
  }, 2 * 60 * 1000);
  alertTimer.unref();

  logger.info('BullMQ QueueEvents listeners initialized', {
    queues: queueEventsInstances.length,
  });
}

async function closeQueueEvents() {
  if (alertTimer) {
    clearInterval(alertTimer);
    alertTimer = null;
  }
  await Promise.allSettled(queueEventsInstances.map((qe) => qe.close()));
  queueEventsInstances.length = 0;
}

module.exports = {
  initQueueEvents,
  closeQueueEvents,
};
