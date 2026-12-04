'use strict';

/**
 * tests/integration/phase9.test.js — Phase 1 Feature Expansion Tests
 * =====================================================================
 * Covers:
 *   1. Notifications REST API & User Notification Preferences
 *   2. Store Credit / Wallet System (ledger, freeze, admin adjust, checkout, cancel & return refunds)
 *   3. Back-in-Stock & Price-Drop Product Alerts (subscriptions + product update triggers)
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');
const Order = require('../../src/models/Order');
const Return = require('../../src/models/Return');
const Wishlist = require('../../src/models/Wishlist');
const Wallet = require('../../src/models/Wallet');
const WalletTransaction = require('../../src/models/WalletTransaction');
const ProductAlert = require('../../src/models/ProductAlert');
const Notification = require('../../src/models/Notification');
const notificationService = require('../../src/services/notification.service');
const walletService = require('../../src/services/wallet.service');
const paymentService = require('../../src/services/payment.service');
const {
  NOTIFICATION_TYPE,
  WALLET_TX_TYPE,
  WALLET_TX_SOURCE,
  PRODUCT_ALERT_TYPE,
} = require('../../src/utils/enums');

async function waitFor(predicate, timeoutMs = 2000, intervalMs = 40) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await predicate();
    if (result) return result;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return predicate();
}

describe('Phase 1 Updates: Notifications, Wallet & Product Alerts', () => {
  let customerUser;
  let customerToken;
  let otherUser;
  let otherToken;
  let adminUser;
  let adminToken;
  let category;

  beforeEach(async () => {
    customerUser = await User.create({
      name: 'Alice Customer',
      email: 'alice.p9@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });

    const custLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'alice.p9@example.com', password: 'Password123!' });
    customerToken = custLogin.body.accessToken;

    otherUser = await User.create({
      name: 'Bob Customer',
      email: 'bob.p9@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });

    const otherLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'bob.p9@example.com', password: 'Password123!' });
    otherToken = otherLogin.body.accessToken;

    adminUser = await User.create({
      name: 'Admin User',
      email: 'admin.p9@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin.p9@example.com', password: 'Password123!' });
    adminToken = adminLogin.body.accessToken;

    category = await Category.create({
      name: 'Gadgets',
      description: 'Consumer electronics and accessories',
    });
  });

  // ── 1. Notifications REST API & Preferences ─────────────────────────────────

  describe('1. Notifications REST API & Preferences', () => {
    it('lists, filters, counts, marks read, and deletes notifications with user isolation', async () => {
      const n1 = await notificationService.createNotification({
        userId: customerUser._id,
        type: NOTIFICATION_TYPE.ORDER,
        title: 'Order Shipped',
        message: 'Your order is on the way.',
      });
      await notificationService.createNotification({
        userId: customerUser._id,
        type: NOTIFICATION_TYPE.PROMO,
        title: 'Flash Sale',
        message: '20% off today.',
      });
      const otherNotif = await notificationService.createNotification({
        userId: otherUser._id,
        type: NOTIFICATION_TYPE.SYSTEM,
        title: 'Welcome',
        message: 'Welcome to the store.',
      });

      // Unread count
      const countRes = await request(app)
        .get('/api/v1/notifications/unread-count')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(countRes.status).toBe(200);
      expect(countRes.body.data.unreadCount).toBe(2);

      // Filter by type
      const promoRes = await request(app)
        .get('/api/v1/notifications?type=promo')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(promoRes.status).toBe(200);
      expect(promoRes.body.data.notifications).toHaveLength(1);
      expect(promoRes.body.data.notifications[0].title).toBe('Flash Sale');

      // Mark one as read
      const readRes = await request(app)
        .patch(`/api/v1/notifications/${n1._id}/read`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(readRes.status).toBe(200);
      expect(readRes.body.data.notification.isRead).toBe(true);

      // Cross-user isolation
      const crossRes = await request(app)
        .patch(`/api/v1/notifications/${otherNotif._id}/read`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(crossRes.status).toBe(404);

      // Filter unreadOnly
      const unreadRes = await request(app)
        .get('/api/v1/notifications?unreadOnly=true')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(unreadRes.status).toBe(200);
      expect(unreadRes.body.data.notifications).toHaveLength(1);
      expect(unreadRes.body.data.unreadCount).toBe(1);

      // Clear read notifications (only n1 should be deleted)
      const clearRes = await request(app)
        .delete('/api/v1/notifications')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(clearRes.status).toBe(200);
      expect(clearRes.body.data.deletedCount).toBe(1);

      // Mark remaining as read and then delete all read
      const markAllRes = await request(app)
        .patch('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(markAllRes.status).toBe(200);
      expect(markAllRes.body.data.modifiedCount).toBe(1);
    });

    it('respects user notificationPreferences when dispatching notifications', async () => {
      const prefRes = await request(app)
        .patch('/api/v1/notifications/preferences')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ promotions: false });

      expect(prefRes.status).toBe(200);
      expect(prefRes.body.data.preferences.promotions).toBe(false);
      expect(prefRes.body.data.preferences.orderUpdates).toBe(true);

      const promoNotif = await notificationService.createNotification({
        userId: customerUser._id,
        type: NOTIFICATION_TYPE.PROMO,
        title: 'Suppressed Promo',
        message: 'Should be skipped.',
      });
      expect(promoNotif).toBeNull();

      const orderNotif = await notificationService.createNotification({
        userId: customerUser._id,
        type: NOTIFICATION_TYPE.ORDER,
        title: 'Order Update',
        message: 'Should be delivered.',
      });
      expect(orderNotif).not.toBeNull();

      const getPrefRes = await request(app)
        .get('/api/v1/notifications/preferences')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(getPrefRes.status).toBe(200);
      expect(getPrefRes.body.data.preferences.promotions).toBe(false);
    });
  });

  // ── 2. Store Credit / Wallet System ─────────────────────────────────────────

  describe('2. Store Credit / Wallet System', () => {
    it('supports lazy creation, admin adjustments, ledger history, idempotent top-ups, and freezing', async () => {
      // Lazy wallet init
      const walletRes = await request(app)
        .get('/api/v1/wallet')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(walletRes.status).toBe(200);
      expect(walletRes.body.data.wallet.balance).toBe(0);

      // Admin credits $100
      const creditRes = await request(app)
        .post(`/api/v1/wallet/admin/${customerUser._id}/adjust`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          type: WALLET_TX_TYPE.CREDIT,
          amount: 100,
          description: 'Promotional store credit',
        });
      expect(creditRes.status).toBe(200);
      expect(creditRes.body.data.wallet.balance).toBe(100);

      // Idempotent top-up simulation (same Stripe PaymentIntent ID)
      const piId = 'pi_topup_test_12345';
      await walletService.creditWallet({
        userId: customerUser._id,
        amount: 25,
        source: WALLET_TX_SOURCE.TOPUP,
        description: 'Top-up',
        referenceId: piId,
      });
      const dupResult = await walletService.creditWallet({
        userId: customerUser._id,
        amount: 25,
        source: WALLET_TX_SOURCE.TOPUP,
        description: 'Top-up',
        referenceId: piId,
      });
      expect(dupResult.duplicate).toBe(true);
      expect(dupResult.wallet.balance).toBe(125);

      // Top-up intent endpoint (mock paymentService.createPaymentIntent)
      const spy = jest
        .spyOn(paymentService, 'createPaymentIntent')
        .mockResolvedValueOnce({
          clientSecret: 'pi_secret_test',
          paymentIntentId: 'pi_topup_mock_1',
        });

      const topupRes = await request(app)
        .post('/api/v1/wallet/topup')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ amount: 50 });
      expect(topupRes.status).toBe(200);
      expect(topupRes.body.data.paymentIntentId).toBe('pi_topup_mock_1');
      spy.mockRestore();

      // Freeze wallet and verify top-up is blocked
      const freezeRes = await request(app)
        .patch(`/api/v1/wallet/admin/${customerUser._id}/freeze`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isFrozen: true });
      expect(freezeRes.status).toBe(200);
      expect(freezeRes.body.data.wallet.isFrozen).toBe(true);

      const blockedTopup = await request(app)
        .post('/api/v1/wallet/topup')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ amount: 20 });
      expect(blockedTopup.status).toBe(403);

      // Unfreeze and inspect transactions
      await request(app)
        .patch(`/api/v1/wallet/admin/${customerUser._id}/freeze`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isFrozen: false });

      const txRes = await request(app)
        .get('/api/v1/wallet/transactions')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(txRes.status).toBe(200);
      expect(txRes.body.data).toHaveLength(2);
    });

    it('pays for orders with wallet, rejects insufficient balance, and refunds on cancel & return', async () => {
      const product = await Product.create({
        name: 'Mechanical Keypad',
        description: 'Compact programmable macro keypad for developers.',
        price: 100,
        category: category._id,
        seller: adminUser._id,
        stock: 10,
        isPublished: true,
      });

      const shippingAddress = {
        street: '456 Market St',
        city: 'San Francisco',
        state: 'CA',
        zip: '94105',
        country: 'US',
        phone: '+14155550199',
      };

      // 1. Attempt wallet order with $0 balance -> must fail & leave stock untouched
      const failOrderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress,
          paymentMethod: 'wallet',
        });
      expect(failOrderRes.status).toBe(400);
      expect(failOrderRes.body.message).toMatch(/Insufficient wallet balance/i);

      const productAfterFail = await Product.findById(product._id);
      expect(productAfterFail.stock).toBe(10);

      // 2. Credit $300 to wallet and place order (100 + 10 shipping + 10 tax = $120)
      await walletService.creditWallet({
        userId: customerUser._id,
        amount: 300,
        source: WALLET_TX_SOURCE.ADMIN_ADJUSTMENT,
        description: 'Seed balance',
      });

      const orderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress,
          paymentMethod: 'wallet',
        });
      expect(orderRes.status).toBe(201);
      const order = orderRes.body.data.order;
      expect(order.isPaid).toBe(true);
      expect(order.paymentStatus).toBe('paid');
      expect(order.orderStatus).toBe('processing');

      let wallet = await Wallet.findOne({ user: customerUser._id });
      expect(wallet.balance).toBe(300 - order.totalPrice);

      // 3. Cancel order -> refunds full order total back to wallet
      const cancelRes = await request(app)
        .patch(`/api/v1/orders/${order._id}/cancel`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ reason: 'Changed mind' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.order.paymentStatus).toBe('refunded');

      wallet = await Wallet.findOne({ user: customerUser._id });
      expect(wallet.balance).toBe(300);

      // 4. Return refund to wallet for a delivered order
      const deliveredOrder = await Order.create({
        user: customerUser._id,
        items: [
          {
            product: product._id,
            name: product.name,
            price: 100,
            quantity: 1,
            subtotal: 100,
          },
        ],
        shippingAddress,
        paymentMethod: 'card',
        paymentStatus: 'paid',
        isPaid: true,
        orderStatus: 'delivered',
        itemsPrice: 100,
        shippingPrice: 10,
        taxPrice: 10,
        totalPrice: 120,
      });

      const returnReqRes = await request(app)
        .post(`/api/v1/orders/${deliveredOrder._id}/returns`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product._id.toString(), quantity: 1, reason: 'changed_mind' }],
        });
      expect(returnReqRes.status).toBe(201);
      const returnId = returnReqRes.body.data.return._id;

      const refundRes = await request(app)
        .post(`/api/v1/returns/${returnId}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ refundTo: 'wallet' });
      expect(refundRes.status).toBe(200);
      expect(refundRes.body.data.return.refundDestination).toBe('wallet');
      expect(refundRes.body.data.walletTransaction.amount).toBe(100);

      wallet = await Wallet.findOne({ user: customerUser._id });
      expect(wallet.balance).toBe(400);

      const txCount = await WalletTransaction.countDocuments({ user: customerUser._id });
      expect(txCount).toBe(4);
    });
  });

  // ── 3. Back-in-Stock & Price-Drop Alerts ────────────────────────────────────

  describe('3. Back-in-Stock & Price-Drop Alerts', () => {
    it('subscribes, validates, lists, deletes, and triggers alerts on product updates', async () => {
      const product = await Product.create({
        name: 'Limited Edition Synth',
        description: 'Portable analog synthesizer with built-in sequencer.',
        price: 200,
        category: category._id,
        seller: adminUser._id,
        stock: 0,
        isPublished: true,
      });

      // Subscribe to back_in_stock while stock is 0
      const stockAlertRes = await request(app)
        .post('/api/v1/alerts')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          productId: product._id.toString(),
          alertType: PRODUCT_ALERT_TYPE.BACK_IN_STOCK,
        });
      expect(stockAlertRes.status).toBe(201);

      // Invalid targetPrice >= currentPrice should fail
      const badPriceRes = await request(app)
        .post('/api/v1/alerts')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          productId: product._id.toString(),
          alertType: PRODUCT_ALERT_TYPE.PRICE_DROP,
          targetPrice: 200,
        });
      expect(badPriceRes.status).toBe(400);

      // Subscribe to price_drop with targetPrice 150
      const priceAlertRes = await request(app)
        .post('/api/v1/alerts')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          productId: product._id.toString(),
          alertType: PRODUCT_ALERT_TYPE.PRICE_DROP,
          targetPrice: 150,
        });
      expect(priceAlertRes.status).toBe(201);

      // Also add product to customer wishlist to verify deduplication (no duplicate notification)
      await Wishlist.create({ user: customerUser._id, products: [product._id] });

      // List active alerts
      const listRes = await request(app)
        .get('/api/v1/alerts')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(2);

      // Restock product 0 -> 15 via PATCH /api/v1/products/:id
      const restockRes = await request(app)
        .patch(`/api/v1/products/${product._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: 15 });
      expect(restockRes.status).toBe(200);
      expect(restockRes.body.data.product.isPublished).toBe(true);

      // Wait for async event listener to persist notification and deactivate alert
      const stockNotifs = await waitFor(async () => {
        const docs = await Notification.find({
          user: customerUser._id,
          type: NOTIFICATION_TYPE.STOCK,
        });
        return docs.length > 0 ? docs : null;
      });
      expect(stockNotifs).toHaveLength(1);

      const deactivatedStockAlert = await ProductAlert.findById(
        stockAlertRes.body.data.alert._id
      );
      expect(deactivatedStockAlert.isActive).toBe(false);
      expect(deactivatedStockAlert.lastTriggeredAt).not.toBeNull();

      // Drop price to 170 (above targetPrice 150) -> ProductAlert should NOT trigger,
      // though Wishlist user gets price-drop notification. Remove wishlist first to test targetPrice strictly.
      await Wishlist.deleteOne({ user: customerUser._id });

      await request(app)
        .patch(`/api/v1/products/${product._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: 170 });

      await new Promise((r) => setTimeout(r, 150));
      let promoNotifs = await Notification.find({
        user: customerUser._id,
        type: NOTIFICATION_TYPE.PROMO,
      });
      expect(promoNotifs).toHaveLength(0);

      // Now drop price to 140 (<= targetPrice 150) -> alert triggers!
      await request(app)
        .patch(`/api/v1/products/${product._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: 140 });

      promoNotifs = await waitFor(async () => {
        const docs = await Notification.find({
          user: customerUser._id,
          type: NOTIFICATION_TYPE.PROMO,
        });
        return docs.length > 0 ? docs : null;
      });
      expect(promoNotifs).toHaveLength(1);

      // Delete price-drop alert
      const delRes = await request(app)
        .delete(`/api/v1/alerts/${priceAlertRes.body.data.alert._id}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(delRes.status).toBe(200);
    });
  });
});
