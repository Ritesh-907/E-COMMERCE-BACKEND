'use strict';

/**
 * services/subscription.service.js — Auto-Reorder Renewal Service
 * =================================================================
 */

const mongoose           = require('mongoose');
const Subscription       = require('../models/Subscription');
const Order              = require('../models/Order');
const User               = require('../models/User');
const orderService       = require('./order.service');
const walletService      = require('./wallet.service');
const marketplaceService = require('./marketplace.service');
const notificationService = require('./notification.service');
const AppError           = require('../utils/AppError');
const logger             = require('../utils/logger');
const {
  SUBSCRIPTION_INTERVAL,
  SUBSCRIPTION_STATUS,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  WALLET_TX_SOURCE,
  NOTIFICATION_TYPE,
} = require('../utils/enums');

const INTERVAL_TO_DAYS = Object.freeze({
  [SUBSCRIPTION_INTERVAL.WEEKLY]:   7,
  [SUBSCRIPTION_INTERVAL.BIWEEKLY]: 14,
  [SUBSCRIPTION_INTERVAL.MONTHLY]:  30,
});

function getIntervalDays(interval) {
  return INTERVAL_TO_DAYS[interval] || 30;
}

/**
 * Execute a single subscription renewal order.
 */
async function executeSubscriptionRenewal(subscription) {
  if (subscription.status !== SUBSCRIPTION_STATUS.ACTIVE) {
    throw new AppError('Only active subscriptions can be renewed.', 400);
  }

  const user = await User.findById(subscription.user).select('_id name email isActive');
  if (!user || !user.isActive) {
    throw new AppError('Subscriber account is inactive or missing.', 400);
  }

  try {
    const items = subscription.items.map((i) => ({
      product:   i.product,
      variantId: i.variantId || null,
      quantity:  i.quantity,
    }));

    const stockCheck = await orderService.validateStock(items);
    if (!stockCheck.valid) {
      throw new AppError(
        `Out of stock: ${stockCheck.outOfStock.map((i) => i.name).join(', ')}`,
        400
      );
    }

    const orderItems = orderService.buildOrderItems(items, stockCheck.products);
    const totals     = orderService.calculateOrderTotals(
      orderItems,
      null,
      subscription.shippingAddress,
      subscription.shippingMethod
    );

    const orderId = new mongoose.Types.ObjectId();
    let paymentFields = {};
    let walletDebited = false;

    if (subscription.paymentMethod === PAYMENT_METHOD.WALLET) {
      await walletService.debitWallet({
        userId:      user._id,
        amount:      totals.totalPrice,
        source:      WALLET_TX_SOURCE.ORDER_PAYMENT,
        description: `Auto-reorder subscription ${subscription._id}`,
        referenceId: orderId.toString(),
      });
      walletDebited = true;

      paymentFields = {
        isPaid:        true,
        paidAt:        new Date(),
        paymentStatus: PAYMENT_STATUS.PAID,
        orderStatus:   ORDER_STATUS.PROCESSING,
        paymentResult: {
          id:            `wallet_${orderId.toString()}`,
          status:        'succeeded',
          update_time:   new Date().toISOString(),
          email_address: user.email,
        },
      };
    }

    try {
      await orderService.decrementStock(orderItems);
    } catch (err) {
      if (walletDebited) {
        await walletService.creditWallet({
          userId:      user._id,
          amount:      totals.totalPrice,
          source:      WALLET_TX_SOURCE.ORDER_REFUND,
          description: `Rollback for failed subscription renewal ${subscription._id}`,
          referenceId: orderId.toString(),
        });
      }
      throw err;
    }

    const order = await Order.create({
      _id:             orderId,
      user:            user._id,
      items:           orderItems,
      shippingAddress: subscription.shippingAddress,
      shippingMethod:  subscription.shippingMethod,
      paymentMethod:   subscription.paymentMethod,
      notes:           `Auto-reorder (${subscription.interval})`,
      trackingEvents: [
        {
          status:      'order_placed',
          description: `Auto-reorder renewal #${subscription.runCount + 1}.`,
          timestamp:   new Date(),
        },
      ],
      ...totals,
      ...paymentFields,
    });

    await marketplaceService.createSubOrdersForOrder(order);

    const now = new Date();
    subscription.lastRunAt    = now;
    subscription.nextRunAt    = new Date(now.getTime() + subscription.intervalDays * 86400_000);
    subscription.lastOrder    = order._id;
    subscription.runCount    += 1;
    subscription.failureCount = 0;
    subscription.lastError    = null;
    await subscription.save();

    notificationService
      .createNotification({
        userId:   user._id,
        type:     NOTIFICATION_TYPE.ORDER,
        title:    'Auto-Reorder Placed',
        message:  `Your ${subscription.interval} subscription order #${order.orderNumber} ($${order.totalPrice.toFixed(2)}) has been placed.`,
        link:     `/orders/${order._id}`,
        metadata: { orderId: order._id, subscriptionId: subscription._id },
      })
      .catch(() => {});

    return order;
  } catch (err) {
    subscription.failureCount = (subscription.failureCount || 0) + 1;
    subscription.lastError    = err.message;
    if (subscription.failureCount >= 3) {
      subscription.status = SUBSCRIPTION_STATUS.PAUSED;
    }
    await subscription.save();

    notificationService
      .createNotification({
        userId:   subscription.user,
        type:     NOTIFICATION_TYPE.ORDER,
        title:    'Subscription Renewal Failed',
        message:  `Auto-reorder failed: ${err.message}`,
        link:     '/subscriptions',
        metadata: { subscriptionId: subscription._id },
      })
      .catch(() => {});

    throw err;
  }
}

/**
 * Process all active subscriptions whose nextRunAt <= now.
 */
async function processDueSubscriptions({ limit = 50 } = {}) {
  const due = await Subscription.find({
    status:    SUBSCRIPTION_STATUS.ACTIVE,
    nextRunAt: { $lte: new Date() },
  }).limit(limit);

  let succeededCount = 0;
  let failedCount    = 0;

  for (const sub of due) {
    try {
      await executeSubscriptionRenewal(sub);
      succeededCount++;
    } catch (err) {
      failedCount++;
      logger.warn('Subscription renewal failed', {
        subscriptionId: sub._id,
        error:          err.message,
      });
    }
  }

  return {
    processedCount: due.length,
    succeededCount,
    failedCount,
  };
}

module.exports = {
  getIntervalDays,
  executeSubscriptionRenewal,
  processDueSubscriptions,
};
