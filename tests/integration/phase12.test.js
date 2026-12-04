'use strict';

/**
 * tests/integration/phase12.test.js — Phase 4 & Phase 5 Integration Tests
 * =========================================================================
 * Phase 4: Faceted Search, Autocomplete, Recently Viewed, Co-Purchases & Q&A
 * Phase 5: Feature Flags, Auto-Reorder Subscriptions & Bulk CSV/JSON Import/Export
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');
const Order = require('../../src/models/Order');
const Subscription = require('../../src/models/Subscription');
const walletService = require('../../src/services/wallet.service');
const { processDueSubscriptions } = require('../../src/jobs/subscription.job');
const { WALLET_TX_SOURCE } = require('../../src/utils/enums');

describe('Phase 4 & 5 Updates: Discovery, Feature Flags, Subscriptions & Bulk Ops', () => {
  let buyerUser;
  let buyerToken;
  let sellerUser;
  let sellerToken;
  let adminUser;
  let adminToken;
  let category;

  const shippingAddress = {
    street: '321 Discovery Way',
    city: 'Denver',
    state: 'CO',
    zip: '80202',
    country: 'US',
    phone: '+13035550111',
  };

  beforeEach(async () => {
    buyerUser = await User.create({
      name: 'Buyer Phase45',
      email: 'buyer.p12@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });
    buyerToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'buyer.p12@example.com', password: 'Password123!' })
    ).body.accessToken;

    sellerUser = await User.create({
      name: 'Seller Phase45',
      email: 'seller.p12@example.com',
      password: 'Password123!',
      role: 'seller',
      isVerified: true,
    });
    sellerToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'seller.p12@example.com', password: 'Password123!' })
    ).body.accessToken;

    adminUser = await User.create({
      name: 'Admin Phase45',
      email: 'admin.p12@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });
    adminToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'admin.p12@example.com', password: 'Password123!' })
    ).body.accessToken;

    category = await Category.create({
      name: 'Coffee Gear',
      description: 'Espresso machines, grinders, and beans',
    });
  });

  // ── Phase 4: Discovery, Search, Q&A & Recommendations ───────────────────────

  describe('Phase 4: Discovery, Search, Q&A & Recommendations', () => {
    it('performs faceted search, autocomplete, recently viewed tracking, co-purchases, and product Q&A', async () => {
      const p1 = await Product.create({
        name: 'Artisan Espresso Grinder',
        description: 'Flat burr precision coffee grinder for home espresso bars.',
        price: 250,
        brand: 'BrewPro',
        category: category._id,
        seller: sellerUser._id,
        stock: 15,
        sold: 30,
        ratings: { average: 4.8, count: 12 },
        tags: ['espresso', 'grinder'],
        isPublished: true,
      });

      const p2 = await Product.create({
        name: 'Artisan Espresso Beans',
        description: 'Single-origin medium roast whole bean coffee for espresso.',
        price: 24,
        brand: 'RoastLab',
        category: category._id,
        seller: sellerUser._id,
        stock: 50,
        sold: 80,
        ratings: { average: 4.2, count: 5 },
        tags: ['espresso', 'beans'],
        isPublished: true,
      });

      const p3 = await Product.create({
        name: 'Pour Over Kettle',
        description: 'Variable temperature gooseneck electric kettle for pour-over.',
        price: 90,
        brand: 'BrewPro',
        category: category._id,
        seller: sellerUser._id,
        stock: 0,
        ratings: { average: 3.5, count: 2 },
        isPublished: true,
      });

      // 1. Faceted search
      const facetRes = await request(app).get(
        '/api/v1/products/search/facets?search=Espresso&brand=BrewPro&inStock=true&minPrice=100'
      );
      expect(facetRes.status).toBe(200);
      expect(facetRes.body.data).toHaveLength(1);
      expect(facetRes.body.data[0].name).toBe('Artisan Espresso Grinder');
      expect(facetRes.body.pagination.facets.brands.length).toBeGreaterThanOrEqual(2);
      expect(facetRes.body.pagination.facets.inStockCount).toBe(2);
      expect(facetRes.body.pagination.facets.ratings['4+']).toBe(2);

      // 2. Autocomplete
      const autoRes = await request(app).get('/api/v1/products/search/autocomplete?q=Art');
      expect(autoRes.status).toBe(200);
      expect(autoRes.body.data.suggestions).toHaveLength(2);

      // 3. Recently viewed tracking via authenticated GET /products/:id
      await request(app)
        .get(`/api/v1/products/${p1._id}`)
        .set('Authorization', `Bearer ${buyerToken}`);
      await request(app)
        .get(`/api/v1/products/${p2._id}`)
        .set('Authorization', `Bearer ${buyerToken}`);

      // Wait briefly for fire-and-forget view recording
      await new Promise((r) => setTimeout(r, 120));

      const recentRes = await request(app)
        .get('/api/v1/products/recommendations/recently-viewed')
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(recentRes.status).toBe(200);
      expect(recentRes.body.data.products).toHaveLength(2);
      expect(recentRes.body.data.products[0]._id).toBe(p2._id.toString());

      // 4. Co-purchase ("Frequently Bought Together") from historical order
      await Order.create({
        user: buyerUser._id,
        items: [
          { product: p1._id, name: p1.name, price: p1.price, quantity: 1, subtotal: 250 },
          { product: p2._id, name: p2.name, price: p2.price, quantity: 2, subtotal: 48 },
        ],
        shippingAddress,
        paymentMethod: 'cod',
        isPaid: true,
        orderStatus: 'delivered',
        itemsPrice: 298,
        shippingPrice: 10,
        taxPrice: 29.8,
        totalPrice: 337.8,
      });

      const fbtRes = await request(app).get(
        `/api/v1/products/${p1._id}/frequently-bought-together`
      );
      expect(fbtRes.status).toBe(200);
      expect(fbtRes.body.data.products[0]._id).toBe(p2._id.toString());
      expect(fbtRes.body.data.products[0].coOccurrences).toBe(2);

      // 5. Product Q&A (ask, seller + verified buyer answer, helpful toggle, delete)
      const askRes = await request(app)
        .post(`/api/v1/products/${p1._id}/questions`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ question: 'Does this grinder support Turkish fine settings?' });
      expect(askRes.status).toBe(201);
      const qId = askRes.body.data.question._id;

      // Seller answers
      const sellerAns = await request(app)
        .post(`/api/v1/products/${p1._id}/questions/${qId}/answers`)
        .set('Authorization', `Bearer ${sellerToken}`)
        .send({ answer: 'Yes, it has stepless micro-adjustment down to Turkish fine.' });
      expect(sellerAns.status).toBe(201);
      expect(sellerAns.body.data.question.answers[0].isSellerAnswer).toBe(true);

      // Verified buyer answers
      const buyerAns = await request(app)
        .post(`/api/v1/products/${p1._id}/questions/${qId}/answers`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ answer: 'I use it daily and confirm it grinds ultra-fine consistently.' });
      expect(buyerAns.status).toBe(201);
      expect(buyerAns.body.data.question.answers[1].isVerifiedBuyer).toBe(true);

      // Toggle helpful vote
      const helpfulRes = await request(app)
        .post(`/api/v1/products/${p1._id}/questions/${qId}/helpful`)
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(helpfulRes.status).toBe(200);
      expect(helpfulRes.body.data.helpfulCount).toBe(1);

      // List Q&A
      const listQ = await request(app).get(`/api/v1/products/${p1._id}/questions`);
      expect(listQ.status).toBe(200);
      expect(listQ.body.data).toHaveLength(1);
    });
  });

  // ── Phase 5: Feature Flags, Subscriptions & Bulk Import/Export ──────────────

  describe('Phase 5: Feature Flags, Subscriptions & Bulk Import/Export', () => {
    it('gates routes with dynamic feature flags and runs auto-reorder subscriptions', async () => {
      const beans = await Product.create({
        name: 'House Espresso Beans',
        description: 'Freshly roasted weekly subscription coffee beans 1kg bag.',
        price: 30,
        category: category._id,
        seller: sellerUser._id,
        stock: 20,
        isPublished: true,
      });

      // Disable subscriptions via Feature Flag
      const disableRes = await request(app)
        .put('/api/v1/feature-flags/subscriptions')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Auto-Reorder Subscriptions',
          enabled: false,
        });
      expect(disableRes.status).toBe(200);
      expect(disableRes.body.data.flag.enabled).toBe(false);

      // Attempt to create subscription -> blocked with 503
      const blockedSub = await request(app)
        .post('/api/v1/subscriptions')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: beans._id.toString(), quantity: 1 }],
          shippingAddress,
          paymentMethod: 'wallet',
          interval: 'weekly',
        });
      expect(blockedSub.status).toBe(503);

      // Re-enable subscriptions
      await request(app)
        .put('/api/v1/feature-flags/subscriptions')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enabled: true });

      const flagsList = await request(app).get('/api/v1/feature-flags');
      expect(flagsList.status).toBe(200);
      expect(flagsList.body.data.flags.find((f) => f.key === 'subscriptions').enabled).toBe(true);

      // Fund wallet ($200) and create weekly subscription
      await walletService.creditWallet({
        userId: buyerUser._id,
        amount: 200,
        source: WALLET_TX_SOURCE.ADMIN_ADJUSTMENT,
        description: 'Subscription balance',
      });

      const subRes = await request(app)
        .post('/api/v1/subscriptions')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: beans._id.toString(), quantity: 1 }],
          shippingAddress,
          paymentMethod: 'wallet',
          interval: 'weekly',
        });
      expect(subRes.status).toBe(201);
      const subId = subRes.body.data.subscription._id;

      // Trigger immediate renewal ("run-now") -> 30 + 10 shipping + 3 tax = $43
      const runNowRes = await request(app)
        .post(`/api/v1/subscriptions/${subId}/run-now`)
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(runNowRes.status).toBe(201);
      expect(runNowRes.body.data.order.isPaid).toBe(true);
      expect(runNowRes.body.data.order.totalPrice).toBe(43);

      // Age nextRunAt and test scheduled processDueSubscriptions()
      await Subscription.updateOne(
        { _id: subId },
        { $set: { nextRunAt: new Date(Date.now() - 60_000) } }
      );
      const dueRes = await processDueSubscriptions();
      expect(dueRes.succeededCount).toBe(1);

      const updatedSub = await Subscription.findById(subId);
      expect(updatedSub.runCount).toBe(2);

      const freshBeans = await Product.findById(beans._id);
      expect(freshBeans.stock).toBe(18);

      // Pause and cancel subscription
      const pauseRes = await request(app)
        .patch(`/api/v1/subscriptions/${subId}`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ status: 'paused' });
      expect(pauseRes.status).toBe(200);
      expect(pauseRes.body.data.subscription.status).toBe('paused');

      const cancelRes = await request(app)
        .delete(`/api/v1/subscriptions/${subId}`)
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.subscription.status).toBe('cancelled');
    });

    it('supports bulk CSV/JSON product import (create + SKU upsert) and CSV/JSON catalog & order exports', async () => {
      // Seed an existing product owned by sellerUser for SKU upsert
      await Product.create({
        name: 'Old Mug Name',
        description: 'Classic ceramic coffee mug for morning brew.',
        price: 15,
        sku: 'MUG-001',
        category: category._id,
        seller: sellerUser._id,
        stock: 5,
        isPublished: true,
      });

      const csvPayload = [
        'name,description,price,stock,category,sku,brand,isPublished,tags',
        'Updated Ceramic Mug,"Upgraded double-walled insulated ceramic coffee mug.",19.99,25,"Coffee Gear",MUG-001,BrewPro,true,mug|ceramic',
        'French Press Pro,"Borosilicate glass french press coffee maker 1L.",49.50,12,"Coffee Gear",FP-100,BrewPro,true,press|coffee',
        'X,"Too short",10,5,"Coffee Gear",BAD-001,BrewPro,true,',
      ].join('\n');

      const importRes = await request(app)
        .post('/api/v1/bulk/products/import')
        .set('Authorization', `Bearer ${sellerToken}`)
        .send({ csv: csvPayload });

      expect(importRes.status).toBe(200);
      expect(importRes.body.data.updatedCount).toBe(1);
      expect(importRes.body.data.importedCount).toBe(1);
      expect(importRes.body.data.failedCount).toBe(1);
      expect(importRes.body.data.errors[0].row).toBe(3);

      // Export seller's products as CSV
      const exportProdCsv = await request(app)
        .get('/api/v1/bulk/products/export?format=csv')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(exportProdCsv.status).toBe(200);
      expect(exportProdCsv.headers['content-type']).toContain('text/csv');
      expect(exportProdCsv.text).toContain('Updated Ceramic Mug');
      expect(exportProdCsv.text).toContain('French Press Pro');

      // Export orders as JSON (admin)
      const exportOrdersJson = await request(app)
        .get('/api/v1/bulk/orders/export?format=json')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(exportOrdersJson.status).toBe(200);
      expect(Array.isArray(exportOrdersJson.body.data.orders)).toBe(true);
    });
  });
});
