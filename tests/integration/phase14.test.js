'use strict';

/**
 * tests/integration/phase14.test.js — Phase 8 Enterprise & Compliance Tests
 * ===========================================================================
 * Covers:
 *   1. GDPR Data Export & Anonymized Account Erasure
 *   2. Order Support Tickets & Dispute Resolution
 *   3. Wholesale / Tiered Bulk Quantity Pricing
 *   4. Conversion Funnel & Monthly Cohort Analytics
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');
const Order = require('../../src/models/Order');
const Cart = require('../../src/models/Cart');
const Wishlist = require('../../src/models/Wishlist');
const Notification = require('../../src/models/Notification');

describe('Phase 8 Updates: GDPR Privacy, Support Tickets, Wholesale Pricing & Funnel Analytics', () => {
  let customerUser;
  let customerToken;
  let otherUser;
  let otherToken;
  let adminUser;
  let adminToken;
  let category;

  const address = {
    street: '999 Enterprise Blvd',
    city: 'Chicago',
    state: 'IL',
    zip: '60601',
    country: 'US',
    phone: '+13125550199',
  };

  beforeEach(async () => {
    customerUser = await User.create({
      name: 'Alice Phase8',
      email: 'alice.p14@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
      addresses: [address],
    });
    customerToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'alice.p14@example.com', password: 'Password123!' })
    ).body.accessToken;

    otherUser = await User.create({
      name: 'Bob Phase8',
      email: 'bob.p14@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });
    otherToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'bob.p14@example.com', password: 'Password123!' })
    ).body.accessToken;

    adminUser = await User.create({
      name: 'Admin Phase8',
      email: 'admin.p14@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });
    adminToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'admin.p14@example.com', password: 'Password123!' })
    ).body.accessToken;

    category = await Category.create({
      name: 'Office Supplies',
      description: 'Wholesale and retail office equipment',
    });
  });

  // ── 1. GDPR Data Export & Anonymized Erasure ────────────────────────────────

  describe('1. GDPR Data Export & Anonymized Erasure', () => {
    it('exports portable user data and anonymizes PII on account erasure', async () => {
      const product = await Product.create({
        name: 'Ergonomic Mouse',
        description: 'Vertical wireless ergonomic mouse with silent clicks.',
        price: 50,
        category: category._id,
        seller: adminUser._id,
        stock: 30,
        isPublished: true,
      });

      await Cart.create({
        user: customerUser._id,
        items: [{ product: product._id, quantity: 1, price: 50 }],
      });
      await Wishlist.create({ user: customerUser._id, products: [product._id] });
      await Order.create({
        user: customerUser._id,
        items: [{ product: product._id, name: product.name, price: 50, quantity: 1, subtotal: 50 }],
        shippingAddress: address,
        paymentMethod: 'cod',
        itemsPrice: 50,
        shippingPrice: 10,
        taxPrice: 5,
        totalPrice: 65,
      });

      // Export GDPR data
      const exportRes = await request(app)
        .get('/api/v1/users/me/export-data')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(exportRes.status).toBe(200);
      expect(exportRes.body.data.export.profile.email).toBe('alice.p14@example.com');
      expect(exportRes.body.data.export.profile.password).toBeUndefined();
      expect(exportRes.body.data.export.orders).toHaveLength(1);
      expect(exportRes.body.data.export.wishlist.products).toHaveLength(1);

      // Wrong password rejected
      const badErase = await request(app)
        .post('/api/v1/users/me/erase')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ currentPassword: 'WrongPassword!' });
      expect(badErase.status).toBe(401);

      // Valid erase anonymizes user & historical order PII and deletes Cart/Wishlist
      const eraseRes = await request(app)
        .post('/api/v1/users/me/erase')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ currentPassword: 'Password123!' });
      expect(eraseRes.status).toBe(200);
      expect(eraseRes.body.data.anonymized).toBe(true);

      const wipedUser = await User.findById(customerUser._id);
      expect(wipedUser.name).toBe('Deleted User');
      expect(wipedUser.isActive).toBe(false);
      expect(wipedUser.isAnonymized).toBe(true);
      expect(wipedUser.addresses).toHaveLength(0);

      const wipedOrder = await Order.findOne({ user: customerUser._id });
      expect(wipedOrder.shippingAddress.street).toBe('[REDACTED]');
      expect(wipedOrder.shippingAddress.phone).toBe('');

      expect(await Cart.countDocuments({ user: customerUser._id })).toBe(0);
      expect(await Wishlist.countDocuments({ user: customerUser._id })).toBe(0);
    });
  });

  // ── 2. Support Tickets & Dispute Resolution ─────────────────────────────────

  describe('2. Support Tickets & Order Disputes', () => {
    it('supports opening order disputes, threaded replies, notifications, and resolution', async () => {
      const product = await Product.create({
        name: 'Mechanical Keyboard',
        description: 'Tactile aluminum mechanical keyboard with hot-swap switches.',
        price: 120,
        category: category._id,
        seller: adminUser._id,
        stock: 10,
        isPublished: true,
      });

      const order = await Order.create({
        user: customerUser._id,
        items: [{ product: product._id, name: product.name, price: 120, quantity: 1, subtotal: 120 }],
        shippingAddress: address,
        paymentMethod: 'cod',
        itemsPrice: 120,
        shippingPrice: 10,
        taxPrice: 12,
        totalPrice: 142,
      });

      // Bob cannot open a ticket for Alice's order
      const forbiddenTicket = await request(app)
        .post('/api/v1/tickets')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({
          orderId: order._id.toString(),
          category: 'order_issue',
          subject: 'Wrong order access',
          message: 'Trying to access another order.',
        });
      expect(forbiddenTicket.status).toBe(403);

      // Alice opens a dispute ticket
      const openRes = await request(app)
        .post('/api/v1/tickets')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          orderId: order._id.toString(),
          category: 'shipping',
          priority: 'high',
          subject: 'Package arrived damaged',
          message: 'Outer box was crushed and keycaps came loose.',
        });
      expect(openRes.status).toBe(201);
      const ticketId = openRes.body.data.ticket._id;

      // Admin replies -> status flips to waiting_customer & notifies Alice
      const adminReply = await request(app)
        .post(`/api/v1/tickets/${ticketId}/messages`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ message: 'Sorry to hear! We are shipping a replacement keycap set today.' });
      expect(adminReply.status).toBe(200);
      expect(adminReply.body.data.ticket.status).toBe('waiting_customer');
      expect(adminReply.body.data.ticket.messages).toHaveLength(2);

      // Alice replies -> status flips back to open
      const custReply = await request(app)
        .post(`/api/v1/tickets/${ticketId}/messages`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ message: 'Thank you, looking forward to the replacement!' });
      expect(custReply.status).toBe(200);
      expect(custReply.body.data.ticket.status).toBe('open');

      // Admin resolves ticket
      const resolveRes = await request(app)
        .patch(`/api/v1/tickets/${ticketId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'resolved',
          resolutionNote: 'Replacement keycaps delivered and accepted.',
        });
      expect(resolveRes.status).toBe(200);
      expect(resolveRes.body.data.ticket.status).toBe('resolved');
      expect(resolveRes.body.data.ticket.resolvedAt).not.toBeNull();

      const notifCount = await Notification.countDocuments({ user: customerUser._id });
      expect(notifCount).toBeGreaterThanOrEqual(2);
    });
  });

  // ── 3. Wholesale / Tiered Bulk Quantity Pricing & Funnel Analytics ──────────

  describe('3. Wholesale Bulk Pricing & Funnel/Cohort Analytics', () => {
    it('applies tiered bulk quantity discounts at quote & checkout and computes funnel/cohort analytics', async () => {
      const product = await Product.create({
        name: 'Thermal Shipping Labels (Roll)',
        description: '4x6 direct thermal adhesive shipping label rolls 500ct.',
        price: 20,
        category: category._id,
        seller: adminUser._id,
        stock: 100,
        isPublished: true,
        bulkPricing: [
          { minQuantity: 5, unitPrice: 16 },
          { minQuantity: 10, unitPrice: 12 },
        ],
      });

      // Quote for qty 3 -> base price $20 * 3 = $60
      const q3 = await request(app)
        .post('/api/v1/orders/shipping-quote')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 3 }],
          shippingAddress: address,
        });
      expect(q3.status).toBe(200);
      expect(q3.body.data.itemsPrice).toBe(60);

      // Quote for qty 5 -> tier 1 ($16 * 5 = $80)
      const q5 = await request(app)
        .post('/api/v1/orders/shipping-quote')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 5 }],
          shippingAddress: address,
        });
      expect(q5.status).toBe(200);
      expect(q5.body.data.itemsPrice).toBe(80);

      // Order qty 10 -> tier 2 ($12 * 10 = $120)
      const ord1 = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 10 }],
          shippingAddress: address,
          paymentMethod: 'cod',
        });
      expect(ord1.status).toBe(201);
      expect(ord1.body.data.order.itemsPrice).toBe(120);

      // Second order for repeat-buyer funnel metric
      const ord2 = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 2 }],
          shippingAddress: address,
          paymentMethod: 'cod',
        });
      expect(ord2.status).toBe(201);

      // Funnel & cohort analytics
      const funnelRes = await request(app)
        .get('/api/v1/analytics/funnel')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(funnelRes.status).toBe(200);
      expect(funnelRes.body.data.funnel.totalOrders).toBe(2);
      expect(funnelRes.body.data.funnel.repeatBuyers).toBe(1);
      expect(funnelRes.body.data.funnel.repeatBuyerRate).toBe(100);

      const cohortRes = await request(app)
        .get('/api/v1/analytics/cohorts')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(cohortRes.status).toBe(200);
      expect(cohortRes.body.data.cohorts.length).toBeGreaterThanOrEqual(1);
      expect(cohortRes.body.data.cohorts[0].totalOrders).toBe(2);
    });
  });
});
