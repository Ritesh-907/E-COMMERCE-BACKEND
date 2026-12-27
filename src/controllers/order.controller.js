'use strict';

/**
 * controllers/order.controller.js — Order Management
 * =====================================================
 */

const mongoose           = require('mongoose');
const Order              = require('../models/Order');
const Cart               = require('../models/Cart');
const Product            = require('../models/Product');
const orderService       = require('../services/order.service');
const couponService      = require('../services/coupon.service');
const paymentService     = require('../services/payment.service');
const walletService      = require('../services/wallet.service');
const reservationService = require('../services/reservation.service');
const invoiceService     = require('../services/invoice.service');
const marketplaceService = require('../services/marketplace.service');
const flashSaleService   = require('../services/flashSale.service');
const giftCardService    = require('../services/giftCard.service');
const loyaltyService     = require('../services/loyalty.service');
const currencyService    = require('../services/currency.service');
const SubOrder           = require('../models/SubOrder');
const asyncHandler       = require('../utils/asyncHandler');
const AppError           = require('../utils/AppError');
const APIFeatures        = require('../utils/apiFeatures');
const { successResponse, createdResponse, paginatedResponse } = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');
const {
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  SHIPPING_METHOD,
  WALLET_TX_SOURCE,
  VALID_STATUS_TRANSITIONS,
} = require('../utils/enums');
const logger         = require('../utils/logger');

// Lazy-load event emitter to avoid circular deps at module load time
const getOrderEmitter = () => require('../events/order.events');

/**
 * Run work inside a MongoDB transaction when supported (replica set / mongos),
 * falling back to non-transactional execution on standalone mongod instances.
 */
async function runWithOptionalTransaction(work) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await work(session);
    });
  } catch (err) {
    const isStandaloneError =
      err?.code === 20 ||
      (typeof err?.message === 'string' &&
        err.message.includes('Transaction numbers are only allowed on a replica set'));
    if (!isStandaloneError) {
      throw err;
    }
    await work(null);
  } finally {
    session.endSession();
  }
}

// ── createOrder ───────────────────────────────────────────────────────────────

exports.createOrder = asyncHandler(async (req, res) => {
  const {
    items,
    shippingAddress,
    paymentMethod,
    couponCode,
    notes,
    shippingMethod = SHIPPING_METHOD.STANDARD,
    reservationId  = null,
    giftCardCode   = null,
  } = req.body;

  if (!items || items.length === 0) {
    throw new AppError('Order must contain at least one item.', 400);
  }

  let products;
  if (reservationId) {
    // Stock was already held by reserveStock — just load published products to snapshot prices
    const ids = items.map((i) => i.product || i.productId);
    const docs = await Product.find({ _id: { $in: ids }, isPublished: true });
    const docMap = new Map(docs.map((d) => [d._id.toString(), d]));
    products = items.map((i) => {
      const p = docMap.get((i.product || i.productId).toString());
      if (!p) throw new AppError('One or more products are unavailable.', 400);
      return p;
    });
  } else {
    // Validate stock and build product-enriched item list
    const stockCheck = await orderService.validateStock(items);
    if (!stockCheck.valid) {
      throw new AppError(
        `The following items are unavailable: ${stockCheck.outOfStock.map((i) => i.name).join(', ')}`,
        400,
        stockCheck.outOfStock
      );
    }
    products = stockCheck.products;
  }

  const orderItems = orderService.buildOrderItems(items, products);

  // Preview active flash sale prices before computing coupon & totals
  const saleMap = await flashSaleService.getActiveSalePriceMap(
    orderItems.map((i) => i.product)
  );
  for (const item of orderItems) {
    const sale = saleMap.get(item.product.toString());
    if (sale && sale.salePrice < item.price) {
      item._basePrice = item.price;
      item.price      = sale.salePrice;
      item.subtotal   = Math.round(sale.salePrice * item.quantity * 100) / 100;
    }
  }

  // Coupon validation (optional)
  let couponDoc    = null;
  let couponMeta   = null;
  if (couponCode) {
    const itemsSubtotal = orderItems.reduce((s, i) => s + i.subtotal, 0);
    const result = await couponService.validateAndApplyCoupon(
      couponCode,
      req.user._id,
      itemsSubtotal
    );
    if (!result.valid) throw new AppError(result.reason, 400);
    couponDoc  = result.coupon;
    couponMeta = { code: couponDoc.code, discount: result.discountAmount };
  }

  // Calculate final totals with regional tax (all server-side — never trust client prices)
  const totals = await orderService.calculateOrderTotalsWithTax(
    orderItems,
    couponDoc,
    shippingAddress,
    shippingMethod
  );

  // Pre-validate gift card if provided
  let giftCardMeta = null;
  if (giftCardCode) {
    const card = await giftCardService.validateGiftCard(giftCardCode);
    const previewApply = Math.round(Math.min(card.balance, totals.totalPrice) * 100) / 100;
    giftCardMeta = { code: card.code, amount: previewApply };
  }

  const payableTotal = Math.round(
    Math.max(0, totals.totalPrice - (giftCardMeta?.amount || 0)) * 100
  ) / 100;

  // Mongoose session for atomicity: flash sale quota + gift card + optional wallet debit + stock + order + sub-orders + cart
  const orderId = new mongoose.Types.ObjectId();
  let order;
  let subOrders = [];

  await runWithOptionalTransaction(async (session) => {
    // Atomically consume flash sale quota & enforce per-user limits if any item is on sale
    if (saleMap.size > 0) {
      await flashSaleService.applyAndConsumeFlashSales(orderItems, req.user._id, session);
    }

    let appliedGiftCard = null;
    if (giftCardCode) {
      appliedGiftCard = await giftCardService.applyGiftCardToOrder({
        code:      giftCardCode,
        userId:    req.user._id,
        orderId,
        maxAmount: totals.totalPrice,
        session,
      });
      giftCardMeta = { code: appliedGiftCard.code, amount: appliedGiftCard.appliedAmount };
    }

    let paymentFields = {};
    let walletDebited = false;

    if (payableTotal === 0 && giftCardMeta?.amount > 0) {
      paymentFields = {
        isPaid:        true,
        paidAt:        new Date(),
        paymentStatus: PAYMENT_STATUS.PAID,
        orderStatus:   ORDER_STATUS.PROCESSING,
        paymentResult: {
          id:            `giftcard_${orderId.toString()}`,
          status:        'succeeded',
          update_time:   new Date().toISOString(),
          email_address: req.user.email,
        },
      };
    } else if (paymentMethod === PAYMENT_METHOD.WALLET && payableTotal > 0) {
      await walletService.debitWallet({
        userId:      req.user._id,
        amount:      payableTotal,
        source:      WALLET_TX_SOURCE.ORDER_PAYMENT,
        description: `Payment for order ${orderId.toString()}`,
        referenceId: orderId.toString(),
        session,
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
          email_address: req.user.email,
        },
      };
    }

    try {
      if (reservationId) {
        await reservationService.consumeReservation(
          reservationId,
          req.user._id,
          orderId,
          orderItems,
          session
        );
      } else {
        await orderService.decrementStock(orderItems, session);
      }
    } catch (err) {
      // Compensate in standalone (non-transactional) MongoDB mode if stock operation fails
      if (walletDebited && !session) {
        await walletService.creditWallet({
          userId:      req.user._id,
          amount:      payableTotal,
          source:      WALLET_TX_SOURCE.ORDER_REFUND,
          description: `Rollback for failed order ${orderId.toString()}`,
          referenceId: orderId.toString(),
        });
      }
      throw err;
    }

    const createOpts = session ? { session } : undefined;
    const [created] = await Order.create(
      [
        {
          _id:             orderId,
          user:            req.user._id,
          items:           orderItems,
          shippingAddress,
          shippingMethod,
          reservation:     reservationId || null,
          paymentMethod,
          notes,
          coupon:          couponMeta,
          giftCard:        giftCardMeta,
          trackingEvents: [
            {
              status:      'order_placed',
              description: 'Order received and confirmed.',
              timestamp:   new Date(),
            },
          ],
          ...totals,
          totalPrice:      payableTotal,
          ...paymentFields,
        },
      ],
      createOpts
    );

    order = created;

    // Split order items into seller-scoped sub-orders
    subOrders = await marketplaceService.createSubOrdersForOrder(order, session);

    // Clear the cart atomically
    await Cart.findOneAndDelete({ user: req.user._id }, session ? { session } : undefined);

    // Mark coupon as used (only after order is confirmed)
    if (couponDoc) {
      await couponService.markCouponUsed(couponDoc._id, req.user._id);
    }
  });

  logger.info('Order created', { orderId: order._id, userId: req.user._id, subOrderCount: subOrders.length });

  // Emit event for confirmation email, notification, etc.
  getOrderEmitter().emit('order.created', { order, user: req.user });

  createdResponse(res, { order, subOrders }, 'Order placed successfully.');
});

// ── getUserOrders ─────────────────────────────────────────────────────────────

exports.getUserOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const filter = { user: req.user._id };

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .populate('items.product', 'name images slug')
      .lean(),
    Order.countDocuments(filter),
  ]);

  paginatedResponse(res, orders, buildPaginationMeta(total, page, limit));
});

// ── getOrderById ──────────────────────────────────────────────────────────────

exports.getOrderById = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid order ID.', 400);
  }

  const order = await Order.findById(req.params.id)
    .populate('user', 'name email')
    .populate('items.product', 'name images slug');

  if (!order) throw new AppError('Order not found.', 404);

  // Non-admins can only view their own orders
  if (
    !['admin', 'super-admin'].includes(req.user.role) &&
    order.user._id.toString() !== req.user._id.toString()
  ) {
    throw new AppError('You do not have permission to view this order.', 403);
  }

  const subOrders = await SubOrder.find({ parentOrder: order._id })
    .populate('seller', 'name email')
    .lean();

  successResponse(res, { order, subOrders });
});

// ── cancelOrder ───────────────────────────────────────────────────────────────

exports.cancelOrder = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid order ID.', 400);
  }

  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found.', 404);

  // Ownership check
  if (
    !['admin', 'super-admin'].includes(req.user.role) &&
    order.user.toString() !== req.user._id.toString()
  ) {
    throw new AppError('You do not have permission to cancel this order.', 403);
  }

  const cancellableStatuses = [ORDER_STATUS.PENDING, ORDER_STATUS.PROCESSING];
  if (!cancellableStatuses.includes(order.orderStatus)) {
    throw new AppError(
      `Orders with status "${order.orderStatus}" cannot be cancelled.`,
      400
    );
  }

  // Restore stock
  await orderService.restoreStock(order.items);

  // Refund if already paid (wallet or Stripe card)
  if (order.isPaid && order.paymentMethod === PAYMENT_METHOD.WALLET) {
    await walletService.creditWallet({
      userId:      order.user,
      amount:      order.totalPrice,
      source:      WALLET_TX_SOURCE.ORDER_REFUND,
      description: `Refund for cancelled order #${order.orderNumber}`,
      referenceId: order._id.toString(),
    });
    order.paymentStatus = PAYMENT_STATUS.REFUNDED;
  } else if (order.isPaid && order.paymentResult?.id) {
    try {
      await paymentService.refundPayment(order.paymentResult.id);
      order.paymentStatus = 'refunded';
    } catch (err) {
      logger.error('Refund failed during cancellation', {
        orderId: order._id,
        error:   err.message,
      });
      // Don't block the cancellation — flag for manual review
    }
  }

  order.orderStatus  = ORDER_STATUS.CANCELLED;
  order.cancelReason = req.body.reason || 'Cancelled by customer';
  await order.save();
  require('../services/cache.service').flush('analytics:*').catch(() => {});

  await marketplaceService.syncSubOrdersOnOrderCancelled(order._id, order.cancelReason);

  getOrderEmitter().emit('order.cancelled', { order, user: req.user });

  successResponse(res, { order }, 'Order cancelled successfully.');
});

// ── Admin: getAllOrders ───────────────────────────────────────────────────────

exports.getAllOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);

  const features = new APIFeatures(Order.find(), req.query)
    .filter()
    .sort()
    .paginate();

  const filter = { ...features.query.getFilter() };
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search) {
    const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const User = require('../models/User');
    const matchingUsers = await User.find({
      $or: [{ name: regex }, { email: regex }],
    })
      .select('_id')
      .lean();
    const userIds = matchingUsers.map((u) => u._id);
    filter.$or = [
      { orderNumber: regex },
      ...(userIds.length > 0 ? [{ user: { $in: userIds } }] : []),
    ];
  }

  const [orders, total, stats] = await Promise.all([
    Order.find(filter)
      .sort(req.query.sort ? req.query.sort.split(',').join(' ') : '-createdAt')
      .skip(skip)
      .limit(limit)
      .populate('user', 'name email')
      .lean(),
    Order.countDocuments(filter),
    // Summary stats in the same round-trip
    Order.aggregate([
      {
        $group: {
          _id:          '$orderStatus',
          count:        { $sum: 1 },
          totalRevenue: { $sum: { $cond: ['$isPaid', '$totalPrice', 0] } },
        },
      },
    ]),
  ]);

  paginatedResponse(res, orders, {
    ...buildPaginationMeta(total, page, limit),
    stats,
  });
});

// ── Admin: updateOrderStatus ──────────────────────────────────────────────────

exports.updateOrderStatus = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid order ID.', 400);
  }

  const { status } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found.', 404);

  // Validate state machine transition
  const allowedNext = VALID_STATUS_TRANSITIONS[order.orderStatus] || [];
  if (!allowedNext.includes(status)) {
    throw new AppError(
      `Cannot transition from "${order.orderStatus}" to "${status}". Allowed: ${allowedNext.join(', ') || 'none'}.`,
      400
    );
  }

  order.orderStatus = status;
  order.trackingEvents.push({
    status,
    description: `Order status updated to "${status}".`,
    timestamp:   new Date(),
  });

  if (status === ORDER_STATUS.DELIVERED) {
    order.isDelivered  = true;
    order.deliveredAt  = Date.now();
  }

  await order.save();

  if (status === ORDER_STATUS.DELIVERED && order.isPaid) {
    loyaltyService.awardPointsForOrder(order).catch(() => {});
  }

  getOrderEmitter().emit('order.statusUpdated', { order });

  successResponse(res, { order }, `Order status updated to "${status}".`);
});

// ── Admin: addTrackingNumber ──────────────────────────────────────────────────

exports.addTrackingNumber = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid order ID.', 400);
  }

  const { trackingNumber, autoShip = true } = req.body;

  if (!trackingNumber) throw new AppError('Tracking number is required.', 400);

  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found.', 404);

  order.trackingNumber = trackingNumber;
  order.trackingEvents.push({
    status:      'tracking_assigned',
    description: `Tracking number assigned: ${trackingNumber}`,
    timestamp:   new Date(),
  });

  // Automatically advance status to shipped if still processing
  if (autoShip && order.orderStatus === ORDER_STATUS.PROCESSING) {
    order.orderStatus = ORDER_STATUS.SHIPPED;
    order.trackingEvents.push({
      status:      ORDER_STATUS.SHIPPED,
      description: 'Order shipped with carrier.',
      timestamp:   new Date(),
    });
    getOrderEmitter().emit('order.statusUpdated', { order });
  }

  await order.save();

  successResponse(res, { order }, 'Tracking number added.');
});

// ── Admin: addTrackingEvent ───────────────────────────────────────────────────

exports.addTrackingEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid order ID.', 400);
  }

  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found.', 404);

  const { status, location = '', description = '' } = req.body;
  order.trackingEvents.push({
    status,
    location,
    description,
    timestamp: new Date(),
  });

  await order.save();

  successResponse(res, { order, trackingEvents: order.trackingEvents }, 'Tracking event recorded.');
});

// ── Shipping Quote ────────────────────────────────────────────────────────────

exports.getShippingQuote = asyncHandler(async (req, res) => {
  const {
    items,
    shippingAddress = { country: 'US' },
    shippingMethod  = SHIPPING_METHOD.STANDARD,
    couponCode,
    giftCardCode,
  } = req.body;

  const ids  = items.map((i) => i.product);
  const docs = await Product.find({ _id: { $in: ids }, isPublished: true });
  const map  = new Map(docs.map((d) => [d._id.toString(), d]));

  const saleMap = await flashSaleService.getActiveSalePriceMap(ids);

  const pricedItems = items.map((i) => {
    const prod = map.get(i.product.toString());
    if (!prod) throw new AppError(`Product ${i.product} not found.`, 404);

    let price = prod.price;
    if (i.variantId) {
      const variant = prod.variants?.id(i.variantId);
      if (!variant) throw new AppError(`Variant ${i.variantId} not found.`, 404);
      price = orderService.resolveTieredUnitPrice(prod, i.quantity, variant.price);
    } else {
      price = orderService.resolveTieredUnitPrice(prod, i.quantity, price);
      const sale = saleMap.get(prod._id.toString());
      if (sale && sale.salePrice < price) price = sale.salePrice;
    }
    return { product: prod, price, quantity: i.quantity };
  });

  let couponDoc = null;
  if (couponCode) {
    const subtotal = pricedItems.reduce((s, x) => s + x.price * x.quantity, 0);
    const result   = await couponService.validateAndApplyCoupon(
      couponCode,
      req.user._id,
      subtotal
    );
    if (!result.valid) throw new AppError(result.reason, 400);
    couponDoc = result.coupon;
  }

  const totals = await orderService.calculateOrderTotalsWithTax(
    pricedItems,
    couponDoc,
    shippingAddress,
    shippingMethod
  );

  let giftCardApplied = 0;
  if (giftCardCode) {
    const card = await giftCardService.validateGiftCard(giftCardCode);
    giftCardApplied = Math.round(Math.min(card.balance, totals.totalPrice) * 100) / 100;
  }

  const payableTotal  = Math.round(Math.max(0, totals.totalPrice - giftCardApplied) * 100) / 100;
  const estimatedDays = orderService.estimateShippingDays(shippingMethod, shippingAddress);

  let displayTotals = null;
  if (req.currency && req.currency !== 'INR') {
    const cur = await currencyService.getCurrencyInfo(req.currency).catch(() => null);
    if (cur) {
      displayTotals = {
        currency:       cur.code,
        symbol:         cur.symbol,
        exchangeRate:   cur.rate,
        itemsPrice:     currencyService.roundForCurrency(totals.itemsPrice * cur.rate, cur.code),
        shippingPrice:  currencyService.roundForCurrency(totals.shippingPrice * cur.rate, cur.code),
        taxPrice:       currencyService.roundForCurrency(totals.taxPrice * cur.rate, cur.code),
        discountAmount: currencyService.roundForCurrency(totals.discountAmount * cur.rate, cur.code),
        totalPrice:     currencyService.roundForCurrency(payableTotal * cur.rate, cur.code),
      };
    }
  }

  successResponse(res, {
    ...totals,
    giftCardApplied,
    totalPrice:    payableTotal,
    shippingMethod,
    estimatedDays,
    ...(displayTotals && { displayTotals }),
  });
});

// ── Stock Reservation Endpoints ───────────────────────────────────────────────

exports.reserveCheckoutStock = asyncHandler(async (req, res) => {
  const { items, ttlMinutes } = req.body;
  const reservation = await reservationService.reserveStock(
    req.user._id,
    items,
    ttlMinutes
  );
  createdResponse(res, { reservation }, 'Stock reserved for checkout.');
});

exports.releaseCheckoutStock = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.reservationId)) {
    throw new AppError('Invalid reservation ID.', 400);
  }
  const reservation = await reservationService.releaseReservation(
    req.params.reservationId,
    req.user._id
  );
  successResponse(res, { reservation }, 'Stock reservation released.');
});

// ── Downloadable Order Invoice ────────────────────────────────────────────────

exports.getOrderInvoice = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid order ID.', 400);
  }

  const order = await Order.findById(req.params.id).populate('user', 'name email').lean();
  if (!order) throw new AppError('Order not found.', 404);

  const isOwner = order.user?._id?.toString() === req.user._id.toString();
  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
  if (!isOwner && !isAdmin) {
    throw new AppError('You do not have permission to access this invoice.', 403);
  }

  const format = String(req.query.format || 'pdf').toLowerCase();

  if (format === 'json') {
    return successResponse(res, { invoice: invoiceService.generateInvoiceData(order) });
  }

  if (format === 'html') {
    const html = invoiceService.generateInvoiceHtml(order);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(html);
  }

  const pdfBuffer = invoiceService.generateInvoicePdf(order);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="invoice-${order.orderNumber}.pdf"`
  );
  return res.status(200).send(pdfBuffer);
});