'use strict';

/**
 * events/relayforge.listener.js — Bridge Domain Emitters to RelayForge
 * ======================================================================
 * Subscribes to orderEmitter, productEmitter, and eventBus so every key
 * e-commerce domain event is published reliably to RelayForge without
 * blocking HTTP handlers or crashing background workers.
 */

const orderEmitter = require('./order.events');
const productEmitter = require('./product.events');
const eventBus = require('./eventBus');
const { publishToRelayForge } = require('../services/relayforge.service');
const logger = require('../utils/logger');

let registered = false;

function serializeOrderPayload(order, user = null) {
  if (!order) return {};
  return {
    orderId: order._id?.toString(),
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    isPaid: Boolean(order.isPaid),
    totalPrice: order.totalPrice,
    currency: order.currency || 'INR',
    itemCount: Array.isArray(order.items) ? order.items.length : 0,
    user: user
      ? { id: user._id?.toString(), name: user.name, email: user.email }
      : order.user
        ? { id: order.user.toString() }
        : null,
  };
}

function serializeProductPayload(product) {
  if (!product) return {};
  return {
    productId: product._id?.toString(),
    name: product.name,
    slug: product.slug,
    sku: product.sku || null,
    price: product.price,
    stock: product.stock,
    sellerId: product.seller?.toString() || null,
  };
}

function forwardEvent(eventType, buildPayload, buildIdempotencyKey) {
  return async (data = {}) => {
    try {
      const payload = buildPayload(data);
      const idempotencyKey = buildIdempotencyKey ? buildIdempotencyKey(data) : undefined;
      await publishToRelayForge(eventType, payload, idempotencyKey);
    } catch (err) {
      // Never crash request/worker flows if RelayForge is temporarily unreachable
      logger.error('Failed to publish event to RelayForge', {
        eventType,
        error: err.message,
      });
    }
  };
}

/**
 * Attach RelayForge forwarding listeners once at server startup.
 */
function registerRelayForgeListeners() {
  if (registered) return false;
  registered = true;

  // ── Order lifecycle events ──────────────────────────────────────────────────
  orderEmitter.on(
    'order.created',
    forwardEvent(
      'order.created',
      ({ order, user }) => serializeOrderPayload(order, user),
      ({ order }) => (order?._id ? `ecom:order.created:${order._id}` : undefined)
    )
  );

  orderEmitter.on(
    'order.paid',
    forwardEvent(
      'order.paid',
      ({ order }) => serializeOrderPayload(order),
      ({ order }) => (order?._id ? `ecom:order.paid:${order._id}` : undefined)
    )
  );

  orderEmitter.on(
    'order.statusUpdated',
    forwardEvent(
      'order.statusUpdated',
      ({ order, user }) => serializeOrderPayload(order, user),
      ({ order }) =>
        order?._id
          ? `ecom:order.statusUpdated:${order._id}:${order.orderStatus}`
          : undefined
    )
  );

  orderEmitter.on(
    'order.cancelled',
    forwardEvent(
      'order.cancelled',
      ({ order, user }) => serializeOrderPayload(order, user),
      ({ order }) => (order?._id ? `ecom:order.cancelled:${order._id}` : undefined)
    )
  );

  // ── Product lifecycle events ────────────────────────────────────────────────
  productEmitter.on(
    'product.created',
    forwardEvent(
      'product.created',
      ({ product }) => serializeProductPayload(product),
      ({ product }) => (product?._id ? `ecom:product.created:${product._id}` : undefined)
    )
  );

  productEmitter.on(
    'product.outOfStock',
    forwardEvent(
      'product.outOfStock',
      ({ product }) => serializeProductPayload(product),
      ({ product }) =>
        product?._id
          ? `ecom:outOfStock:${product._id}:${product.updatedAt?.getTime?.() || Date.now()}`
          : undefined
    )
  );

  productEmitter.on(
    'product.backInStock',
    forwardEvent(
      'product.backInStock',
      ({ product, variantIds = [] }) => ({
        ...serializeProductPayload(product),
        variantIds,
      }),
      ({ product }) =>
        product?._id
          ? `ecom:stock:${product._id}:${product.updatedAt?.getTime?.() || Date.now()}`
          : undefined
    )
  );

  productEmitter.on(
    'product.priceDropped',
    forwardEvent(
      'product.priceDropped',
      ({ product, oldPrice }) => ({
        ...serializeProductPayload(product),
        oldPrice,
        newPrice: product?.price,
      }),
      ({ product }) =>
        product?._id ? `ecom:price:${product._id}:${product.price}` : undefined
    )
  );

  // ── Distributed EventBus events (Returns & Marketplace SubOrders) ───────────
  eventBus.on(
    'return.requested',
    forwardEvent(
      'return.requested',
      (data) => ({
        returnId: data.returnId?.toString(),
        orderId: data.orderId?.toString(),
        userId: data.user?._id?.toString() || null,
      }),
      (data) => (data?.returnId ? `ecom:return.requested:${data.returnId}` : undefined)
    )
  );

  eventBus.on(
    'order.refunded',
    forwardEvent(
      'order.refunded',
      (data) => ({
        returnId: data.returnId?.toString() || null,
        orderId: data.orderId?.toString() || null,
        amount: data.amount,
      }),
      (data) =>
        data?.returnId || data?.orderId
          ? `ecom:order.refunded:${data.returnId || data.orderId}`
          : undefined
    )
  );

  eventBus.on(
    'suborder.delivered',
    forwardEvent(
      'suborder.delivered',
      (data) => ({
        subOrderId: data.subOrderId?.toString(),
        parentOrderId: data.parentOrderId?.toString() || null,
        sellerId: data.sellerId?.toString() || null,
        sellerNetAmount: data.sellerNetAmount,
      }),
      (data) =>
        data?.subOrderId ? `ecom:suborder.delivered:${data.subOrderId}` : undefined
    )
  );

  logger.info('RelayForge domain event listeners registered');
  return true;
}

module.exports = {
  registerRelayForgeListeners,
  serializeOrderPayload,
  serializeProductPayload,
};
