'use strict';

/**
 * utils/enums.js — Application Enumerations
 * ============================================
 * Single source of truth for all enum values used in models,
 * controllers, validators, and middleware.
 *
 * Import from here instead of hardcoding strings like 'admin' or
 * 'pending' — typos become a load-time ReferenceError instead of a
 * silent runtime bug.
 */

// ── User roles ────────────────────────────────────────────────────────────────

const USER_ROLES = Object.freeze({
  USER:   'user',
  ADMIN:  'admin',
  SELLER: 'seller',
  SUPERADMIN: 'super-admin'
});

// ── Order status ──────────────────────────────────────────────────────────────

const ORDER_STATUS = Object.freeze({
  PENDING:    'pending',
  PROCESSING: 'processing',
  SHIPPED:    'shipped',
  DELIVERED:  'delivered',
  CANCELLED:  'cancelled',
});

// ── Valid order status state machine ─────────────────────────────────────────
// Used in order.controller.js → updateOrderStatus to prevent illegal transitions.

const VALID_STATUS_TRANSITIONS = Object.freeze({
  [ORDER_STATUS.PENDING]:    [ORDER_STATUS.PROCESSING, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.PROCESSING]: [ORDER_STATUS.SHIPPED,    ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.SHIPPED]:    [ORDER_STATUS.DELIVERED],
  [ORDER_STATUS.DELIVERED]:  [],
  [ORDER_STATUS.CANCELLED]:  [],
});

// ── Payment status ────────────────────────────────────────────────────────────

const PAYMENT_STATUS = Object.freeze({
  PENDING:  'pending',
  PAID:     'paid',
  FAILED:   'failed',
  REFUNDED: 'refunded',
});

// ── Payment method ────────────────────────────────────────────────────────────

const PAYMENT_METHOD = Object.freeze({
  CARD:   'card',
  COD:    'cod',    // Cash on Delivery
  WALLET: 'wallet',
});

// ── Coupon type ───────────────────────────────────────────────────────────────

const COUPON_TYPE = Object.freeze({
  PERCENTAGE: 'percentage',
  FIXED:      'fixed',
});

// ── Notification type ─────────────────────────────────────────────────────────

const NOTIFICATION_TYPE = Object.freeze({
  ORDER:  'order',   // Order status changes, payment confirmations
  PROMO:  'promo',   // Price drops, sale announcements
  SYSTEM: 'system',  // Account events, welcome messages
  REVIEW: 'review',  // Review replies, helpful votes
  STOCK:  'stock',   // Back-in-stock, low-stock admin alerts
});

// ── Review sort options ───────────────────────────────────────────────────────

const REVIEW_SORT = Object.freeze({
  NEWEST:  'newest',
  HIGHEST: 'highest',
  LIKED:   'liked',
});

// ── Storage provider ──────────────────────────────────────────────────────────

const STORAGE_PROVIDER = Object.freeze({
  CLOUDINARY: 'cloudinary',
  S3:         's3',
  LOCAL:      'local',
});

// ── Wallet transaction type & source ──────────────────────────────────────────

const WALLET_TX_TYPE = Object.freeze({
  CREDIT: 'credit',
  DEBIT:  'debit',
});

const WALLET_TX_SOURCE = Object.freeze({
  TOPUP:            'topup',
  ORDER_PAYMENT:    'order_payment',
  ORDER_REFUND:     'order_refund',
  RETURN_REFUND:    'return_refund',
  ADMIN_ADJUSTMENT: 'admin_adjustment',
  GIFT_CARD:        'gift_card',
  LOYALTY_REDEEM:   'loyalty_redeem',
});

// ── Product alert type ────────────────────────────────────────────────────────

const PRODUCT_ALERT_TYPE = Object.freeze({
  BACK_IN_STOCK: 'back_in_stock',
  PRICE_DROP:    'price_drop',
});

// ── Shipping method ───────────────────────────────────────────────────────────

const SHIPPING_METHOD = Object.freeze({
  STANDARD:  'standard',
  EXPRESS:   'express',
  OVERNIGHT: 'overnight',
});

// ── Marketplace / Seller enums ────────────────────────────────────────────────

const SELLER_VERIFICATION_STATUS = Object.freeze({
  PENDING:   'pending',
  APPROVED:  'approved',
  REJECTED:  'rejected',
  SUSPENDED: 'suspended',
});

const SUB_ORDER_PAYOUT_STATUS = Object.freeze({
  PENDING:   'pending',
  AVAILABLE: 'available',
  PAID:      'paid',
  REVERSED:  'reversed',
});

const PAYOUT_STATUS = Object.freeze({
  REQUESTED:  'requested',
  PROCESSING: 'processing',
  PAID:       'paid',
  REJECTED:   'rejected',
  FAILED:     'failed',
});

const PAYOUT_DESTINATION = Object.freeze({
  STRIPE_CONNECT: 'stripe_connect',
  BANK_TRANSFER:  'bank_transfer',
  WALLET:         'wallet',
});

// ── Subscriptions / Auto-Reorder ──────────────────────────────────────────────

const SUBSCRIPTION_INTERVAL = Object.freeze({
  WEEKLY:   'weekly',
  BIWEEKLY: 'biweekly',
  MONTHLY:  'monthly',
});

const SUBSCRIPTION_STATUS = Object.freeze({
  ACTIVE:    'active',
  PAUSED:    'paused',
  CANCELLED: 'cancelled',
});

// ─────────────────────────────────────────────────────────────────────────────

module.exports = {
  USER_ROLES,
  ORDER_STATUS,
  VALID_STATUS_TRANSITIONS,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
  COUPON_TYPE,
  NOTIFICATION_TYPE,
  REVIEW_SORT,
  STORAGE_PROVIDER,
  WALLET_TX_TYPE,
  WALLET_TX_SOURCE,
  PRODUCT_ALERT_TYPE,
  SHIPPING_METHOD,
  SELLER_VERIFICATION_STATUS,
  SUB_ORDER_PAYOUT_STATUS,
  PAYOUT_STATUS,
  PAYOUT_DESTINATION,
  SUBSCRIPTION_INTERVAL,
  SUBSCRIPTION_STATUS,
};