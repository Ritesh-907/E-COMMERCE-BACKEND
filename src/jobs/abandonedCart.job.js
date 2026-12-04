'use strict';

/**
 * jobs/abandonedCart.job.js — Abandoned Cart Recovery Job
 * ==========================================================
 * Periodically finds non-empty carts whose lastActivityAt has been idle
 * past the configured threshold without a recent reminder, creates an in-app
 * notification, and queues a recovery email.
 */

const cron   = require('node-cron');
const Cart   = require('../models/Cart');
const logger = require('../utils/logger');
const { NOTIFICATION_TYPE } = require('../utils/enums');

const getNotificationService = () => require('../services/notification.service');
const getAddEmailJob         = () => require('./email.job').addEmailJob;

const DEFAULT_INACTIVITY_MINUTES = parseInt(
  process.env.ABANDONED_CART_MINUTES || '120',
  10
);

/**
 * Scan for idle carts and notify eligible users.
 *
 * @param {{ inactivityMinutes?: number, limit?: number }} [options]
 * @returns {Promise<{ scannedCount: number, notifiedCount: number }>}
 */
async function processAbandonedCarts({
  inactivityMinutes = DEFAULT_INACTIVITY_MINUTES,
  limit = 100,
} = {}) {
  const jobName = 'processAbandonedCarts';
  const cutoff  = new Date(Date.now() - inactivityMinutes * 60 * 1000);

  const carts = await Cart.find({
    'items.0':              { $exists: true },
    lastActivityAt:         { $lte: cutoff },
    recoveryReminderSentAt: null,
  })
    .limit(limit)
    .populate('user', '_id name email isActive notificationPreferences')
    .populate('items.product', 'name slug price isPublished');

  if (carts.length === 0) {
    return { scannedCount: 0, notifiedCount: 0 };
  }

  const notificationService = getNotificationService();
  const addEmailJob         = getAddEmailJob();
  let notifiedCount         = 0;

  for (const cart of carts) {
    try {
      const user = cart.user;
      if (!user || !user.isActive) continue;

      const activeItems = (cart.items || []).filter(
        (i) => i.product && i.product.isPublished
      );
      if (activeItems.length === 0) continue;

      const itemCount = activeItems.reduce((sum, i) => sum + i.quantity, 0);

      await notificationService.createNotification({
        userId:   user._id,
        type:     NOTIFICATION_TYPE.PROMO,
        title:    'You left items in your cart',
        message:  `You have ${itemCount} item(s) waiting in your cart. Complete your checkout before they sell out!`,
        link:     '/cart',
        metadata: { cartId: cart._id, itemCount },
      });

      const prefs = user.notificationPreferences || {};
      if (user.email && prefs.email !== false && prefs.promotions !== false) {
        await addEmailJob('abandonedCart', user.email, {
          user: { _id: user._id, name: user.name, email: user.email },
          cart: { _id: cart._id, items: activeItems },
        });
      }

      cart.recoveryReminderSentAt = new Date();
      cart.recoveryCount          = (cart.recoveryCount || 0) + 1;
      await cart.save({ validateBeforeSave: false });

      notifiedCount++;
    } catch (err) {
      logger.error(`[${jobName}] Failed processing cart`, {
        cartId: cart._id,
        error:  err.message,
      });
    }
  }

  logger.info(`[${jobName}] Completed`, {
    scannedCount:  carts.length,
    notifiedCount,
  });

  return { scannedCount: carts.length, notifiedCount };
}

function initAbandonedCartJob() {
  // Run every 30 minutes
  cron.schedule(
    '*/30 * * * *',
    () => {
      processAbandonedCarts().catch((err) => {
        logger.error('processAbandonedCarts cron failed', { error: err.message });
      });
    },
    { timezone: 'UTC' }
  );

  logger.info('Abandoned cart recovery job initialized (every 30 minutes)');
}

module.exports = {
  processAbandonedCarts,
  initAbandonedCartJob,
};
