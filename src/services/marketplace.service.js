'use strict';

/**
 * services/marketplace.service.js — Multi-Vendor Sub-Orders, Commissions & Payouts
 * ====================================================================================
 */

const mongoose      = require('mongoose');
const Order         = require('../models/Order');
const Product       = require('../models/Product');
const SellerProfile = require('../models/SellerProfile');
const SubOrder      = require('../models/SubOrder');
const SellerPayout  = require('../models/SellerPayout');
const AppError      = require('../utils/AppError');
const logger        = require('../utils/logger');
const { LOW_STOCK_THRESHOLD } = require('../utils/constants');
const {
  ORDER_STATUS,
  VALID_STATUS_TRANSITIONS,
  SELLER_VERIFICATION_STATUS,
  SUB_ORDER_PAYOUT_STATUS,
  PAYOUT_STATUS,
  PAYOUT_DESTINATION,
  WALLET_TX_SOURCE,
  NOTIFICATION_TYPE,
} = require('../utils/enums');

const getNotificationService = () => require('./notification.service');
const getWalletService       = () => require('./wallet.service');
const getPaymentService      = () => require('./payment.service');
const getLoyaltyService      = () => require('./loyalty.service');

const DEFAULT_COMMISSION_RATE = parseFloat(
  process.env.DEFAULT_PLATFORM_COMMISSION_RATE || '0.10'
);

const round2 = (n) => Math.round(Number(n) * 100) / 100;

/**
 * Split a newly created parent Order into seller-scoped SubOrders.
 * Items without a `seller` are platform-owned and do not generate a SubOrder.
 */
async function createSubOrdersForOrder(order, session = null) {
  const sellerBuckets = new Map();

  for (const item of order.items || []) {
    if (!item.seller) continue;
    const key = item.seller.toString();
    if (!sellerBuckets.has(key)) sellerBuckets.set(key, []);
    sellerBuckets.get(key).push(item);
  }

  if (sellerBuckets.size === 0) return [];

  const sellerIds = Array.from(sellerBuckets.keys());
  const profilesQuery = SellerProfile.find({ user: { $in: sellerIds } }).select(
    'user commissionRate'
  );
  if (session) profilesQuery.session(session);
  const profiles = await profilesQuery.lean();

  const commissionMap = new Map(
    profiles.map((p) => [p.user.toString(), p.commissionRate])
  );

  const initialStatus = order.isPaid
    ? ORDER_STATUS.PROCESSING
    : ORDER_STATUS.PENDING;

  const docs = [];

  for (const [sellerId, items] of sellerBuckets.entries()) {
    const itemsSubtotal    = round2(items.reduce((s, i) => s + i.subtotal, 0));
    const commissionRate   = commissionMap.has(sellerId)
      ? commissionMap.get(sellerId)
      : DEFAULT_COMMISSION_RATE;
    const commissionAmount = round2(itemsSubtotal * commissionRate);
    const sellerNetAmount  = round2(Math.max(0, itemsSubtotal - commissionAmount));

    docs.push({
      parentOrder:     order._id,
      buyer:           order.user,
      seller:          sellerId,
      items:           items.map((i) => ({
        product:    i.product,
        name:       i.name,
        image:      i.image,
        price:      i.price,
        quantity:   i.quantity,
        subtotal:   i.subtotal,
        variantId:  i.variantId || null,
        sku:        i.sku || null,
        attributes: i.attributes || {},
      })),
      shippingAddress:   order.shippingAddress,
      shippingMethod:    order.shippingMethod || 'standard',
      itemsSubtotal,
      commissionRate,
      commissionAmount,
      sellerNetAmount,
      fulfillmentStatus: initialStatus,
      trackingEvents: [
        {
          status:      'suborder_created',
          description: `Vendor fulfillment created for order #${order.orderNumber}.`,
          timestamp:   new Date(),
        },
      ],
    });
  }

  const created = await SubOrder.create(
    docs,
    session ? { session } : undefined
  );

  return created;
}

/**
 * Advance pending SubOrders to processing when parent Order payment succeeds.
 */
async function syncSubOrdersOnOrderPaid(orderId) {
  await SubOrder.updateMany(
    { parentOrder: orderId, fulfillmentStatus: ORDER_STATUS.PENDING },
    {
      $set: { fulfillmentStatus: ORDER_STATUS.PROCESSING },
      $push: {
        trackingEvents: {
          status:      ORDER_STATUS.PROCESSING,
          description: 'Parent order payment confirmed; ready for vendor fulfillment.',
          timestamp:   new Date(),
        },
      },
    }
  );
}

/**
 * Cancel non-delivered SubOrders and reverse pending payouts when parent Order cancels.
 */
async function syncSubOrdersOnOrderCancelled(orderId, reason = 'Parent order cancelled') {
  const cancellable = await SubOrder.find({
    parentOrder:       orderId,
    fulfillmentStatus: { $in: [ORDER_STATUS.PENDING, ORDER_STATUS.PROCESSING] },
  });

  for (const sub of cancellable) {
    sub.fulfillmentStatus = ORDER_STATUS.CANCELLED;
    sub.payoutStatus      = SUB_ORDER_PAYOUT_STATUS.REVERSED;
    sub.cancelledAt       = new Date();
    sub.trackingEvents.push({
      status:      ORDER_STATUS.CANCELLED,
      description: reason,
      timestamp:   new Date(),
    });
    await sub.save();
  }
}

/**
 * Idempotently credit seller's payoutBalance when a paid SubOrder is delivered.
 */
async function creditSellerEarningsForSubOrder(subOrder) {
  const claimed = await SubOrder.findOneAndUpdate(
    {
      _id:          subOrder._id,
      payoutStatus: SUB_ORDER_PAYOUT_STATUS.PENDING,
    },
    { $set: { payoutStatus: SUB_ORDER_PAYOUT_STATUS.AVAILABLE } },
    { new: true }
  );

  if (!claimed) return null;

  const profile = await SellerProfile.findOneAndUpdate(
    { user: claimed.seller },
    {
      $inc: {
        payoutBalance: claimed.sellerNetAmount,
        totalEarnings: claimed.sellerNetAmount,
      },
    },
    { new: true }
  );

  if (profile) {
    const cleanBal = round2(profile.payoutBalance);
    const cleanTot = round2(profile.totalEarnings);
    if (cleanBal !== profile.payoutBalance || cleanTot !== profile.totalEarnings) {
      profile.payoutBalance = cleanBal;
      profile.totalEarnings = cleanTot;
      await profile.save();
    }
  }

  return claimed;
}

/**
 * Sync parent Order status based on all sibling SubOrders' fulfillment statuses.
 */
async function syncParentOrderFromSubOrders(parentOrderId) {
  const siblings = await SubOrder.find({ parentOrder: parentOrderId })
    .select('fulfillmentStatus')
    .lean();

  if (siblings.length === 0) return;

  const parent = await Order.findById(parentOrderId);
  if (!parent) return;

  const statuses     = siblings.map((s) => s.fulfillmentStatus);
  const allDelivered = statuses.every((s) => s === ORDER_STATUS.DELIVERED);
  const allShippedOrDone = statuses.every((s) =>
    [ORDER_STATUS.SHIPPED, ORDER_STATUS.DELIVERED].includes(s)
  );

  if (allDelivered && parent.orderStatus !== ORDER_STATUS.DELIVERED) {
    parent.orderStatus = ORDER_STATUS.DELIVERED;
    parent.isDelivered = true;
    parent.deliveredAt = new Date();
    parent.trackingEvents.push({
      status:      ORDER_STATUS.DELIVERED,
      description: 'All vendor shipments delivered.',
      timestamp:   new Date(),
    });
    await parent.save();

    if (parent.isPaid) {
      getLoyaltyService().awardPointsForOrder(parent).catch(() => {});
    }
  } else if (
    allShippedOrDone &&
    parent.orderStatus === ORDER_STATUS.PROCESSING
  ) {
    parent.orderStatus = ORDER_STATUS.SHIPPED;
    parent.trackingEvents.push({
      status:      ORDER_STATUS.SHIPPED,
      description: 'All vendor shipments dispatched.',
      timestamp:   new Date(),
    });
    await parent.save();
  }
}

/**
 * Seller or Admin updates fulfillment status / tracking for a SubOrder.
 */
async function updateSubOrderStatus(
  subOrderId,
  actorUser,
  { status, trackingNumber, location = '', description = '' }
) {
  const subOrder = await SubOrder.findById(subOrderId).populate('parentOrder');
  if (!subOrder) {
    throw new AppError('Sub-order not found.', 404);
  }

  const isAdmin = ['admin', 'super-admin'].includes(actorUser.role);
  if (!isAdmin && subOrder.seller.toString() !== actorUser._id.toString()) {
    throw new AppError('You are not authorized to manage this sub-order.', 403);
  }

  if (status && status !== subOrder.fulfillmentStatus) {
    const allowed = VALID_STATUS_TRANSITIONS[subOrder.fulfillmentStatus] || [];
    if (!allowed.includes(status)) {
      throw new AppError(
        `Cannot transition sub-order from "${subOrder.fulfillmentStatus}" to "${status}". Allowed: ${allowed.join(', ') || 'none'}.`,
        400
      );
    }
    subOrder.fulfillmentStatus = status;
  }

  if (trackingNumber) {
    subOrder.trackingNumber = trackingNumber;
  }

  subOrder.trackingEvents.push({
    status:      status || 'tracking_updated',
    location,
    description:
      description ||
      (trackingNumber
        ? `Tracking assigned (${trackingNumber})`
        : `Status updated to "${subOrder.fulfillmentStatus}".`),
    timestamp: new Date(),
  });

  if (subOrder.fulfillmentStatus === ORDER_STATUS.DELIVERED) {
    subOrder.deliveredAt = new Date();
  } else if (subOrder.fulfillmentStatus === ORDER_STATUS.CANCELLED) {
    subOrder.cancelledAt  = new Date();
    subOrder.payoutStatus = SUB_ORDER_PAYOUT_STATUS.REVERSED;
  }

  await subOrder.save();

  // Credit seller balance if delivered and parent order is paid
  if (
    subOrder.fulfillmentStatus === ORDER_STATUS.DELIVERED &&
    subOrder.parentOrder?.isPaid
  ) {
    await creditSellerEarningsForSubOrder(subOrder);
  }

  await syncParentOrderFromSubOrders(subOrder.parentOrder._id);

  if (subOrder.fulfillmentStatus === ORDER_STATUS.DELIVERED) {
    try {
      require('../events/eventBus').emit('suborder.delivered', {
        subOrderId: subOrder._id,
        parentOrderId: subOrder.parentOrder._id,
        sellerId: subOrder.seller,
        sellerNetAmount: subOrder.sellerNetAmount,
      });
    } catch {
      // Event emission is non-blocking
    }
  }

  return subOrder;
}

/**
 * Seller requests a payout from their available payoutBalance.
 */
async function requestSellerPayout(
  sellerUserId,
  { amount, destination = PAYOUT_DESTINATION.STRIPE_CONNECT, notes = '' }
) {
  const roundedAmount = round2(amount);
  if (!Number.isFinite(roundedAmount) || roundedAmount < 1) {
    throw new AppError('Minimum payout request is $1.00.', 400);
  }

  const profile = await SellerProfile.findOne({ user: sellerUserId });
  if (!profile) {
    throw new AppError('Seller profile not found.', 404);
  }

  if (profile.verificationStatus !== SELLER_VERIFICATION_STATUS.APPROVED) {
    throw new AppError('Seller account must be approved before requesting payouts.', 403);
  }

  if (
    destination === PAYOUT_DESTINATION.STRIPE_CONNECT &&
    !profile.stripeAccountId
  ) {
    throw new AppError(
      'Please configure your Stripe Connect account ID on your seller profile first.',
      400
    );
  }

  // Atomic balance debit so concurrent payout requests cannot double-spend
  const updatedProfile = await SellerProfile.findOneAndUpdate(
    { _id: profile._id, payoutBalance: { $gte: roundedAmount } },
    { $inc: { payoutBalance: -roundedAmount } },
    { new: true }
  );

  if (!updatedProfile) {
    throw new AppError(
      `Insufficient payout balance. Available: $${round2(profile.payoutBalance).toFixed(2)}.`,
      400
    );
  }

  const cleanBal = Math.max(0, round2(updatedProfile.payoutBalance));
  if (cleanBal !== updatedProfile.payoutBalance) {
    updatedProfile.payoutBalance = cleanBal;
    await updatedProfile.save();
  }

  const payout = await SellerPayout.create({
    seller:        sellerUserId,
    sellerProfile: profile._id,
    amount:        roundedAmount,
    destination,
    notes,
    status:        PAYOUT_STATUS.REQUESTED,
  });

  logger.info('Seller payout requested', {
    payoutId:     payout._id,
    sellerUserId,
    amount:       roundedAmount,
    destination,
  });

  return { payout, availableBalance: cleanBal };
}

/**
 * Admin approves (processes transfer) or rejects a seller payout request.
 */
async function processSellerPayout(payoutId, adminUserId, { action, adminNote = '' }) {
  const payout = await SellerPayout.findOneAndUpdate(
    {
      _id:    payoutId,
      status: { $in: [PAYOUT_STATUS.REQUESTED, PAYOUT_STATUS.PROCESSING] },
    },
    { $set: { status: PAYOUT_STATUS.PROCESSING } },
    { new: true }
  ).populate('sellerProfile');

  if (!payout) {
    throw new AppError('Pending payout request not found.', 404);
  }

  if (action === 'reject') {
    payout.status      = PAYOUT_STATUS.REJECTED;
    payout.adminNote   = adminNote;
    payout.processedBy = adminUserId;
    payout.processedAt = new Date();
    await payout.save();

    // Restore balance back to seller profile
    await SellerProfile.findByIdAndUpdate(payout.sellerProfile._id, {
      $inc: { payoutBalance: payout.amount },
    });

    setImmediate(() => {
      getNotificationService()
        .createNotification({
          userId:   payout.seller,
          type:     NOTIFICATION_TYPE.SYSTEM,
          title:    'Payout Request Rejected',
          message:  `Your payout request ${payout.payoutNumber} ($${payout.amount.toFixed(2)}) was rejected and funds were returned to your balance.`,
          link:     '/seller/payouts',
          metadata: { payoutId: payout._id },
        })
        .catch(() => {});
    });

    return payout;
  }

  // Approve & execute payout
  if (payout.destination === PAYOUT_DESTINATION.STRIPE_CONNECT) {
    try {
      const transfer = await getPaymentService().createConnectTransfer(
        payout.amount,
        payout.sellerProfile.stripeAccountId,
        {
          payoutId: payout._id.toString(),
          sellerId: payout.seller.toString(),
        }
      );
      payout.stripeTransferId = transfer.id;
    } catch (err) {
      if (process.env.NODE_ENV === 'production') {
        // Revert to requested on production failure
        payout.status = PAYOUT_STATUS.FAILED;
        payout.adminNote = err.message;
        await payout.save();
        await SellerProfile.findByIdAndUpdate(payout.sellerProfile._id, {
          $inc: { payoutBalance: payout.amount },
        });
        throw err;
      }
      payout.stripeTransferId = `tr_mock_${payout._id.toString().slice(-8)}`;
    }
  } else if (payout.destination === PAYOUT_DESTINATION.WALLET) {
    await getWalletService().creditWallet({
      userId:      payout.seller,
      amount:      payout.amount,
      source:      WALLET_TX_SOURCE.ADMIN_ADJUSTMENT,
      description: `Seller payout ${payout.payoutNumber} deposited to store wallet`,
      referenceId: payout._id.toString(),
      performedBy: adminUserId,
    });
  }

  payout.status      = PAYOUT_STATUS.PAID;
  payout.adminNote   = adminNote;
  payout.processedBy = adminUserId;
  payout.processedAt = new Date();
  await payout.save();

  await SellerProfile.findByIdAndUpdate(payout.sellerProfile._id, {
    $inc: { totalPaidOut: payout.amount },
  });

  setImmediate(() => {
    getNotificationService()
      .createNotification({
        userId:   payout.seller,
        type:     NOTIFICATION_TYPE.SYSTEM,
        title:    'Payout Sent!',
        message:  `Your payout ${payout.payoutNumber} of $${payout.amount.toFixed(2)} has been processed.`,
        link:     '/seller/payouts',
        metadata: { payoutId: payout._id, amount: payout.amount },
      })
      .catch(() => {});
  });

  return payout;
}

/**
 * Seller-scoped dashboard analytics (revenue, commissions, top products, low stock).
 */
async function getSellerAnalytics(sellerUserId) {
  const sellerObjId = new mongoose.Types.ObjectId(sellerUserId);

  const [profile, subOrderStats, statusBreakdown, topProducts, lowStockProducts] =
    await Promise.all([
      SellerProfile.findOne({ user: sellerObjId })
        .select('storeName slug verificationStatus commissionRate payoutBalance totalEarnings totalPaidOut')
        .lean(),

      SubOrder.aggregate([
        {
          $match: {
            seller:            sellerObjId,
            fulfillmentStatus: { $ne: ORDER_STATUS.CANCELLED },
          },
        },
        {
          $group: {
            _id:             null,
            grossRevenue:    { $sum: '$itemsSubtotal' },
            totalCommission: { $sum: '$commissionAmount' },
            netEarnings:     { $sum: '$sellerNetAmount' },
            totalSubOrders:  { $sum: 1 },
          },
        },
      ]),

      SubOrder.aggregate([
        { $match: { seller: sellerObjId } },
        { $group: { _id: '$fulfillmentStatus', count: { $sum: 1 } } },
      ]),

      Product.find({ seller: sellerObjId })
        .sort({ sold: -1 })
        .limit(5)
        .select('name slug price sold stock ratings')
        .lean(),

      Product.find({
        seller: sellerObjId,
        stock:  { $lte: LOW_STOCK_THRESHOLD },
      })
        .sort({ stock: 1 })
        .limit(10)
        .select('name slug stock price')
        .lean(),
    ]);

  const summary = subOrderStats[0] || {
    grossRevenue:    0,
    totalCommission: 0,
    netEarnings:     0,
    totalSubOrders:  0,
  };

  const ordersByStatus = {};
  for (const row of statusBreakdown) {
    ordersByStatus[row._id] = row.count;
  }

  return {
    profile,
    summary: {
      grossRevenue:    round2(summary.grossRevenue),
      totalCommission: round2(summary.totalCommission),
      netEarnings:     round2(summary.netEarnings),
      totalSubOrders:  summary.totalSubOrders,
      availableBalance: round2(profile?.payoutBalance || 0),
      totalPaidOut:    round2(profile?.totalPaidOut || 0),
    },
    ordersByStatus,
    topProducts,
    lowStockProducts,
  };
}

module.exports = {
  createSubOrdersForOrder,
  syncSubOrdersOnOrderPaid,
  syncSubOrdersOnOrderCancelled,
  creditSellerEarningsForSubOrder,
  updateSubOrderStatus,
  requestSellerPayout,
  processSellerPayout,
  getSellerAnalytics,
};
