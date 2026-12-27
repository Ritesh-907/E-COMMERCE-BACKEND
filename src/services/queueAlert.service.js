'use strict';

/**
 * services/queueAlert.service.js — Admin Queue Health Alerts (With Cooldown)
 * ===========================================================================
 * Alerts admin users via notificationService when:
 *   1. Failed jobs in the last 10 minutes exceed QUEUE_ALERT_FAIL_THRESHOLD (default 10)
 *   2. A queue is paused
 *   3. A worker-backed queue has 0 workers online
 * Uses per-(queue, alertType) cooldown (`QUEUE_ALERT_COOLDOWN_MS`, default 15 min).
 */

const User = require('../models/User');
const notificationService = require('./notification.service');
const logger = require('../utils/logger');

const FAIL_WINDOW_MS = 10 * 60 * 1000;
const recentFailures = new Map(); // queueName -> number[] timestamps
const lastAlertSent = new Map();  // `${queueName}:${type}` -> timestamp

function getThreshold() {
  return Number(process.env.QUEUE_ALERT_FAIL_THRESHOLD) || 10;
}

function getCooldownMs() {
  return Number(process.env.QUEUE_ALERT_COOLDOWN_MS) || 15 * 60 * 1000;
}

function canSendAlert(queueName, alertType) {
  const key = `${queueName}:${alertType}`;
  const last = lastAlertSent.get(key) || 0;
  if (Date.now() - last < getCooldownMs()) {
    return false;
  }
  lastAlertSent.set(key, Date.now());
  return true;
}

async function notifyAdmins(title, message, metadata = {}) {
  try {
    const admins = await User.find({ role: { $in: ['admin', 'super-admin'] }, isActive: true })
      .select('_id')
      .lean();

    await Promise.allSettled(
      admins.map((admin) =>
        notificationService.createNotification({
          userId: admin._id,
          type: 'system_alert',
          title,
          message,
          link: '/queues',
          metadata,
          force: true,
        })
      )
    );
  } catch (err) {
    logger.warn('Failed to dispatch queue alert notification', { error: err.message });
  }
}

async function recordFailureAndCheck(queueName) {
  const now = Date.now();
  const list = (recentFailures.get(queueName) || []).filter((ts) => now - ts <= FAIL_WINDOW_MS);
  list.push(now);
  recentFailures.set(queueName, list);

  const threshold = getThreshold();
  if (list.length > threshold && canSendAlert(queueName, 'high_failures')) {
    await notifyAdmins(
      `High failure rate on ${queueName}`,
      `Queue "${queueName}" recorded ${list.length} failed jobs in the last 10 minutes (threshold: ${threshold}).`,
      { queueName, failureCount: list.length, threshold }
    );
  }
}

async function checkQueueHealthAlerts() {
  try {
    const { getRegisteredQueues } = require('../jobs/registry');
    const queues = getRegisteredQueues();

    for (const { name, queue } of queues) {
      if (!queue || name === 'dead-letter-queue') continue;

      const [isPaused, workerCount] = await Promise.all([
        queue.isPaused().catch(() => false),
        typeof queue.getWorkersCount === 'function' ? queue.getWorkersCount().catch(() => 1) : 1,
      ]);

      if (isPaused && canSendAlert(name, 'paused')) {
        await notifyAdmins(
          `Queue paused: ${name}`,
          `Queue "${name}" is currently paused and will not process jobs until resumed.`,
          { queueName: name, isPaused: true }
        );
      }

      if (workerCount === 0 && canSendAlert(name, 'no_workers')) {
        await notifyAdmins(
          `No workers online for ${name}`,
          `Queue "${name}" has 0 active workers connected.`,
          { queueName: name, workerCount: 0 }
        );
      }
    }
  } catch (err) {
    logger.debug('Queue health alert check skipped', { error: err.message });
  }
}

module.exports = {
  recordFailureAndCheck,
  checkQueueHealthAlerts,
};
