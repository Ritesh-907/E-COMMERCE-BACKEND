'use strict';

/**
 * services/reservation.service.js — Atomic Inventory Reservation Service
 * ========================================================================
 * Reserves available product/variant stock using conditional atomic updates
 * (`stock >= qty`) so concurrent checkouts never oversell, and cleanly
 * restores stock on cancellation or TTL expiry.
 */

const Product          = require('../models/Product');
const StockReservation = require('../models/StockReservation');
const AppError         = require('../utils/AppError');
const logger           = require('../utils/logger');

const DEFAULT_RESERVATION_MINUTES = parseInt(
  process.env.STOCK_RESERVATION_MINUTES || '15',
  10
);

/**
 * Restore stock / decrement reserved for a list of reserved items.
 */
async function releaseReservedItems(items, session = null) {
  const opts = session ? { session } : undefined;

  await Promise.all(
    items.map(async (item) => {
      if (item.variantId) {
        await Product.updateOne(
          { _id: item.product, 'variants._id': item.variantId },
          {
            $inc: {
              stock:                item.quantity,
              reserved:             -item.quantity,
              'variants.$.stock':    item.quantity,
              'variants.$.reserved': -item.quantity,
            },
          },
          opts
        );
      } else {
        await Product.updateOne(
          { _id: item.product },
          {
            $inc: {
              stock:    item.quantity,
              reserved: -item.quantity,
            },
          },
          opts
        );
      }
    })
  );
}

/**
 * Atomically reserve stock for checkout items.
 * Rolls back any partial decrements if a later item lacks stock.
 *
 * @param  {string|ObjectId} userId
 * @param  {Array<{ product: string, variantId?: string|null, quantity: number }>} items
 * @param  {number} [ttlMinutes]
 * @returns {Promise<StockReservationDocument>}
 */
async function reserveStock(userId, items, ttlMinutes = DEFAULT_RESERVATION_MINUTES) {
  const normalized = items.map((i) => ({
    product:   (i.product || i.productId).toString(),
    variantId: i.variantId ? i.variantId.toString() : null,
    quantity:  Number(i.quantity),
  }));

  const reservedSoFar = [];

  try {
    for (const item of normalized) {
      let updated;

      if (item.variantId) {
        updated = await Product.findOneAndUpdate(
          {
            _id:         item.product,
            isPublished: true,
            stock:       { $gte: item.quantity },
            variants: {
              $elemMatch: {
                _id:   item.variantId,
                stock: { $gte: item.quantity },
              },
            },
          },
          {
            $inc: {
              stock:                -item.quantity,
              reserved:             item.quantity,
              'variants.$.stock':    -item.quantity,
              'variants.$.reserved': item.quantity,
            },
          },
          { new: true }
        );
      } else {
        updated = await Product.findOneAndUpdate(
          {
            _id:         item.product,
            isPublished: true,
            stock:       { $gte: item.quantity },
          },
          {
            $inc: {
              stock:    -item.quantity,
              reserved: item.quantity,
            },
          },
          { new: true }
        );
      }

      if (!updated) {
        throw new AppError(
          `Unable to reserve product ${item.product}: insufficient stock or unavailable.`,
          400
        );
      }

      reservedSoFar.push(item);
    }

    const safeTtl = Math.max(1, Math.min(120, Number(ttlMinutes) || DEFAULT_RESERVATION_MINUTES));
    const expiresAt = new Date(Date.now() + safeTtl * 60 * 1000);

    const reservation = await StockReservation.create({
      user:   userId,
      items:  normalized,
      status: 'active',
      expiresAt,
    });

    logger.info('Stock reserved for checkout', {
      reservationId: reservation._id,
      userId,
      itemCount:     normalized.length,
      expiresAt,
    });

    return reservation;
  } catch (err) {
    if (reservedSoFar.length > 0) {
      await releaseReservedItems(reservedSoFar).catch(() => {});
    }
    throw err;
  }
}

/**
 * Explicitly release an active stock reservation and restore available stock.
 */
async function releaseReservation(reservationId, userId = null, nextStatus = 'released') {
  const filter = { _id: reservationId, status: 'active' };
  if (userId) filter.user = userId;

  const reservation = await StockReservation.findOneAndUpdate(
    filter,
    { $set: { status: nextStatus } },
    { new: true }
  );

  if (!reservation) {
    throw new AppError('Active stock reservation not found.', 404);
  }

  await releaseReservedItems(reservation.items);

  logger.info('Stock reservation released', {
    reservationId: reservation._id,
    status:        nextStatus,
  });

  return reservation;
}

/**
 * Convert an active reservation into a confirmed order.
 * Verifies ownership, expiry, and matching items, then moves reserved -> sold.
 */
async function consumeReservation(reservationId, userId, orderId, orderItems, session = null) {
  const now  = new Date();
  const opts = { new: true };
  if (session) opts.session = session;

  const reservation = await StockReservation.findOneAndUpdate(
    {
      _id:       reservationId,
      user:      userId,
      status:    'active',
      expiresAt: { $gt: now },
    },
    {
      $set: {
        status: 'converted',
        order:  orderId,
      },
    },
    opts
  );

  if (!reservation) {
    throw new AppError('Stock reservation is invalid, already used, or expired.', 400);
  }

  // Verify reserved items match order items 1:1
  const resSignature = reservation.items
    .map((i) => `${i.product.toString()}:${i.variantId ? i.variantId.toString() : ''}:${i.quantity}`)
    .sort()
    .join('|');
  const orderSignature = orderItems
    .map((i) => `${i.product.toString()}:${i.variantId ? i.variantId.toString() : ''}:${i.quantity}`)
    .sort()
    .join('|');

  if (resSignature !== orderSignature) {
    // Revert reservation back to active if items mismatch
    await StockReservation.updateOne(
      { _id: reservation._id },
      { $set: { status: 'active', order: null } },
      session ? { session } : undefined
    );
    throw new AppError('Order items do not match the reserved items.', 400);
  }

  // Move reserved count -> sold count
  const updateOpts = session ? { session } : undefined;
  await Promise.all(
    reservation.items.map(async (item) => {
      if (item.variantId) {
        await Product.updateOne(
          { _id: item.product, 'variants._id': item.variantId },
          {
            $inc: {
              reserved:             -item.quantity,
              sold:                 item.quantity,
              'variants.$.reserved': -item.quantity,
            },
          },
          updateOpts
        );
      } else {
        await Product.updateOne(
          { _id: item.product },
          {
            $inc: {
              reserved: -item.quantity,
              sold:     item.quantity,
            },
          },
          updateOpts
        );
      }
    })
  );

  return reservation;
}

/**
 * Release all expired active reservations (called by scheduled cleanup job).
 *
 * @returns {Promise<{ releasedCount: number }>}
 */
async function releaseExpiredReservations() {
  const expired = await StockReservation.find({
    status:    'active',
    expiresAt: { $lte: new Date() },
  }).select('_id');

  let releasedCount = 0;

  for (const doc of expired) {
    try {
      await releaseReservation(doc._id, null, 'expired');
      releasedCount++;
    } catch {
      // Already handled concurrently
    }
  }

  if (releasedCount > 0) {
    logger.info('Expired stock reservations released', { releasedCount });
  }

  return { releasedCount };
}

module.exports = {
  reserveStock,
  releaseReservation,
  consumeReservation,
  releaseExpiredReservations,
};
