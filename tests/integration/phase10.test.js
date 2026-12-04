'use strict';

/**
 * tests/integration/phase10.test.js — Phase 2 Checkout & Commerce Upgrades Tests
 * ==============================================================================
 * Covers:
 *   1. Idempotency-Key guard on checkout & payments
 *   2. Atomic Inventory Reservations (hold, convert, release, batch rollback, expiry cleanup)
 *   3. Tiered/Zone Shipping Quotes, Shipment Tracking Timeline, and PDF/HTML/JSON Invoices
 *   4. Abandoned Cart Recovery tracking & background job
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');
const Order = require('../../src/models/Order');
const Cart = require('../../src/models/Cart');
const Notification = require('../../src/models/Notification');
const StockReservation = require('../../src/models/StockReservation');
const reservationService = require('../../src/services/reservation.service');
const { processAbandonedCarts } = require('../../src/jobs/abandonedCart.job');
const { SHIPPING_METHOD, NOTIFICATION_TYPE } = require('../../src/utils/enums');

describe('Phase 2 Updates: Idempotency, Reservations, Shipping/Invoices & Abandoned Carts', () => {
  let customerUser;
  let customerToken;
  let otherUser;
  let otherToken;
  let adminUser;
  let adminToken;
  let category;

  const domesticAddress = {
    street: '100 Main St',
    city: 'Austin',
    state: 'TX',
    zip: '78701',
    country: 'US',
    phone: '+15125550100',
  };

  beforeEach(async () => {
    customerUser = await User.create({
      name: 'Alice Phase2',
      email: 'alice.p10@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });

    const custLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'alice.p10@example.com', password: 'Password123!' });
    customerToken = custLogin.body.accessToken;

    otherUser = await User.create({
      name: 'Bob Phase2',
      email: 'bob.p10@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });

    const otherLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'bob.p10@example.com', password: 'Password123!' });
    otherToken = otherLogin.body.accessToken;

    adminUser = await User.create({
      name: 'Admin Phase2',
      email: 'admin.p10@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin.p10@example.com', password: 'Password123!' });
    adminToken = adminLogin.body.accessToken;

    category = await Category.create({
      name: 'Hardware',
      description: 'Electronics and accessories',
    });
  });

  // ── 1. Idempotency Keys ─────────────────────────────────────────────────────

  describe('1. Idempotency Keys on Checkout', () => {
    it('replays identical response for repeated Idempotency-Key and rejects mismatched payloads', async () => {
      const product = await Product.create({
        name: 'USB-C Dock',
        description: 'Multi-port Thunderbolt and USB-C desktop docking station.',
        price: 120,
        category: category._id,
        seller: adminUser._id,
        stock: 5,
        isPublished: true,
      });

      const payload = {
        items: [{ product: product._id.toString(), quantity: 2 }],
        shippingAddress: domesticAddress,
        paymentMethod: 'cod',
      };

      const key = 'checkout-key-001';

      // First request creates order
      const res1 = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', key)
        .send(payload);
      expect(res1.status).toBe(201);
      expect(res1.headers['x-idempotent-replayed']).toBeUndefined();

      // Retry with same key & payload -> replays cached 201 without duplicating order or decrementing stock
      const res2 = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', key)
        .send(payload);
      expect(res2.status).toBe(201);
      expect(res2.headers['x-idempotent-replayed']).toBe('true');
      expect(res2.body.data.order._id).toBe(res1.body.data.order._id);

      const orderCount = await Order.countDocuments({ user: customerUser._id });
      expect(orderCount).toBe(1);

      const refreshedProduct = await Product.findById(product._id);
      expect(refreshedProduct.stock).toBe(3);

      // Reusing same key with a different payload -> 422
      const res3 = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', key)
        .send({
          ...payload,
          items: [{ product: product._id.toString(), quantity: 1 }],
        });
      expect(res3.status).toBe(422);
    });
  });

  // ── 2. Inventory Reservations ───────────────────────────────────────────────

  describe('2. Inventory Reservations & Expiry Cleanup', () => {
    it('reserves stock atomically, converts on checkout, releases on cancel, and expires via cleanup', async () => {
      const p1 = await Product.create({
        name: 'Studio Monitor',
        description: 'Reference nearfield studio monitor speaker with ribbon tweeter.',
        price: 300,
        category: category._id,
        seller: adminUser._id,
        stock: 2,
        isPublished: true,
      });

      const p2 = await Product.create({
        name: 'XLR Cable',
        description: 'Balanced 10ft braided XLR studio microphone cable.',
        price: 25,
        category: category._id,
        seller: adminUser._id,
        stock: 1,
        isPublished: true,
      });

      // Multi-item reserve where second item lacks stock -> must roll back p1 cleanly!
      const badReserve = await request(app)
        .post('/api/v1/orders/reserve-stock')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [
            { product: p1._id.toString(), quantity: 1 },
            { product: p2._id.toString(), quantity: 5 },
          ],
        });
      expect(badReserve.status).toBe(400);

      let freshP1 = await Product.findById(p1._id);
      expect(freshP1.stock).toBe(2);
      expect(freshP1.reserved).toBe(0);

      // Customer 1 reserves 2 units of p1
      const res1 = await request(app)
        .post('/api/v1/orders/reserve-stock')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: p1._id.toString(), quantity: 2 }],
          ttlMinutes: 15,
        });
      expect(res1.status).toBe(201);
      const reservationId = res1.body.data.reservation._id;

      freshP1 = await Product.findById(p1._id);
      expect(freshP1.stock).toBe(0);
      expect(freshP1.reserved).toBe(2);

      // Customer 2 tries to reserve 1 unit of p1 -> blocked cleanly
      const res2 = await request(app)
        .post('/api/v1/orders/reserve-stock')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({
          items: [{ product: p1._id.toString(), quantity: 1 }],
        });
      expect(res2.status).toBe(400);

      // Customer 1 converts reservation into an order -> moves reserved -> sold
      const orderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: p1._id.toString(), quantity: 2 }],
          shippingAddress: domesticAddress,
          paymentMethod: 'cod',
          reservationId,
        });
      expect(orderRes.status).toBe(201);

      freshP1 = await Product.findById(p1._id);
      expect(freshP1.stock).toBe(0);
      expect(freshP1.reserved).toBe(0);
      expect(freshP1.sold).toBe(2);

      // Release flow + expiry cleanup flow on p2
      const holdP2 = await request(app)
        .post('/api/v1/orders/reserve-stock')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ items: [{ product: p2._id.toString(), quantity: 1 }] });
      expect(holdP2.status).toBe(201);

      const relRes = await request(app)
        .delete(`/api/v1/orders/reserve-stock/${holdP2.body.data.reservation._id}`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(relRes.status).toBe(200);

      let freshP2 = await Product.findById(p2._id);
      expect(freshP2.stock).toBe(1);
      expect(freshP2.reserved).toBe(0);

      // Create an expired reservation and run releaseExpiredReservations()
      const expRes = await request(app)
        .post('/api/v1/orders/reserve-stock')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ items: [{ product: p2._id.toString(), quantity: 1 }] });
      expect(expRes.status).toBe(201);

      await StockReservation.updateOne(
        { _id: expRes.body.data.reservation._id },
        { $set: { expiresAt: new Date(Date.now() - 60_000) } }
      );

      const cleanup = await reservationService.releaseExpiredReservations();
      expect(cleanup.releasedCount).toBe(1);

      freshP2 = await Product.findById(p2._id);
      expect(freshP2.stock).toBe(1);
      expect(freshP2.reserved).toBe(0);
    });
  });

  // ── 3. Shipping Quotes, Tracking Timeline & Invoices ────────────────────────

  describe('3. Shipping Quotes, Tracking Timeline & Invoices', () => {
    it('computes shipping quotes, tracks shipment timeline events, and serves PDF/HTML/JSON invoices', async () => {
      const product = await Product.create({
        name: 'Ergonomic Desk Chair',
        description: 'Adjustable lumbar support mesh ergonomic office chair.',
        price: 200,
        category: category._id,
        seller: adminUser._id,
        stock: 10,
        isPublished: true,
      });

      // Domestic express quote
      const quoteDom = await request(app)
        .post('/api/v1/orders/shipping-quote')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress: { country: 'US' },
          shippingMethod: SHIPPING_METHOD.EXPRESS,
        });
      expect(quoteDom.status).toBe(200);
      expect(quoteDom.body.data.shippingPrice).toBe(25);
      expect(quoteDom.body.data.taxPrice).toBe(20);
      expect(quoteDom.body.data.totalPrice).toBe(245);
      expect(quoteDom.body.data.estimatedDays).toEqual({ min: 2, max: 3 });

      // International overnight quote
      const quoteIntl = await request(app)
        .post('/api/v1/orders/shipping-quote')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress: { country: 'DE' },
          shippingMethod: SHIPPING_METHOD.OVERNIGHT,
        });
      expect(quoteIntl.status).toBe(200);
      expect(quoteIntl.body.data.shippingPrice).toBe(75);

      // Place express order
      const orderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress: domesticAddress,
          shippingMethod: SHIPPING_METHOD.EXPRESS,
          paymentMethod: 'cod',
        });
      expect(orderRes.status).toBe(201);
      const orderId = orderRes.body.data.order._id;
      expect(orderRes.body.data.order.shippingPrice).toBe(25);
      expect(orderRes.body.data.order.trackingEvents).toHaveLength(1);

      // Admin adds carrier tracking event
      const trackRes = await request(app)
        .post(`/api/v1/orders/admin/${orderId}/tracking-events`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'in_transit',
          location: 'Memphis, TN Hub',
          description: 'Arrived at regional sorting facility.',
        });
      expect(trackRes.status).toBe(200);
      expect(trackRes.body.data.trackingEvents).toHaveLength(2);
      expect(trackRes.body.data.trackingEvents[1].location).toBe('Memphis, TN Hub');

      // Download PDF invoice
      const pdfRes = await request(app)
        .get(`/api/v1/orders/${orderId}/invoice?format=pdf`)
        .set('Authorization', `Bearer ${customerToken}`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');
      expect(pdfRes.body.toString('utf8').startsWith('%PDF-1.4')).toBe(true);

      // JSON invoice
      const jsonInv = await request(app)
        .get(`/api/v1/orders/${orderId}/invoice?format=json`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(jsonInv.status).toBe(200);
      expect(jsonInv.body.data.invoice.totals.shippingPrice).toBe(25);

      // Unauthorized user cannot download invoice
      const forbiddenInv = await request(app)
        .get(`/api/v1/orders/${orderId}/invoice?format=json`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(forbiddenInv.status).toBe(403);
    });
  });

  // ── 4. Abandoned Cart Recovery ──────────────────────────────────────────────

  describe('4. Abandoned Cart Recovery', () => {
    it('notifies users with idle carts once and resets recovery state when cart items change', async () => {
      const product = await Product.create({
        name: 'Noise Cancelling Earbuds',
        description: 'True wireless earbuds with active noise cancellation.',
        price: 149.99,
        category: category._id,
        seller: adminUser._id,
        stock: 20,
        isPublished: true,
      });

      // Add item to cart via API
      const addRes = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: product._id.toString(), quantity: 1 });
      expect(addRes.status).toBe(200);

      // Fresh cart (< 120 min idle) should not be reminded yet
      const firstRun = await processAbandonedCarts({ inactivityMinutes: 120 });
      expect(firstRun.notifiedCount).toBe(0);

      // Age lastActivityAt to 3 hours ago
      await Cart.updateOne(
        { user: customerUser._id },
        { $set: { lastActivityAt: new Date(Date.now() - 180 * 60 * 1000) } }
      );

      const secondRun = await processAbandonedCarts({ inactivityMinutes: 120 });
      expect(secondRun.notifiedCount).toBe(1);

      const notifs = await Notification.find({
        user: customerUser._id,
        type: NOTIFICATION_TYPE.PROMO,
      });
      expect(notifs).toHaveLength(1);
      expect(notifs[0].title).toMatch(/left items in your cart/i);

      // Running again immediately must not double-notify
      const thirdRun = await processAbandonedCarts({ inactivityMinutes: 120 });
      expect(thirdRun.notifiedCount).toBe(0);

      // Updating cart items resets recoveryReminderSentAt
      await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: product._id.toString(), quantity: 1 });

      const refreshedCart = await Cart.findOne({ user: customerUser._id });
      expect(refreshedCart.recoveryReminderSentAt).toBeNull();
      expect(refreshedCart.recoveryCount).toBe(1);
    });
  });
});
