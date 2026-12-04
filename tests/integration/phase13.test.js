'use strict';

/**
 * tests/integration/phase13.test.js — Phase 6 & Phase 7 Integration Tests
 * =========================================================================
 * Phase 6: Gift Cards, Loyalty Points & Tiers, Flash Sales, Product Bundles
 * Phase 7: Multi-Currency Conversion, Regional Tax Rules & i18n Localization
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');
const Wallet = require('../../src/models/Wallet');
const LoyaltyAccount = require('../../src/models/LoyaltyAccount');
const walletService = require('../../src/services/wallet.service');
const { WALLET_TX_SOURCE } = require('../../src/utils/enums');

describe('Phase 6 & 7 Updates: Promotions, Loyalty, Multi-Currency, Tax & i18n', () => {
  let buyerUser;
  let buyerToken;
  let adminUser;
  let adminToken;
  let category;

  const caAddress = {
    street: '500 Sunset Blvd',
    city: 'Los Angeles',
    state: 'CA',
    zip: '90028',
    country: 'US',
    phone: '+13105550199',
  };

  beforeEach(async () => {
    buyerUser = await User.create({
      name: 'Buyer Phase67',
      email: 'buyer.p13@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });
    buyerToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'buyer.p13@example.com', password: 'Password123!' })
    ).body.accessToken;

    adminUser = await User.create({
      name: 'Admin Phase67',
      email: 'admin.p13@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });
    adminToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'admin.p13@example.com', password: 'Password123!' })
    ).body.accessToken;

    category = await Category.create({
      name: 'Audio Studio',
      translations: {
        es: { name: 'Estudio de Audio' },
      },
    });
  });

  // ── Phase 6: Gift Cards, Loyalty, Flash Sales & Bundles ─────────────────────

  describe('Phase 6: Gift Cards, Loyalty, Flash Sales & Bundles', () => {
    it('supports gift card purchase, balance check, wallet redemption, and checkout payment', async () => {
      await walletService.creditWallet({
        userId: buyerUser._id,
        amount: 200,
        source: WALLET_TX_SOURCE.ADMIN_ADJUSTMENT,
        description: 'Seed wallet',
      });

      // Purchase $50 gift card via wallet
      const purchaseRes = await request(app)
        .post('/api/v1/gift-cards/purchase')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          amount: 50,
          recipientEmail: 'friend@example.com',
          message: 'Happy Birthday!',
        });
      expect(purchaseRes.status).toBe(201);
      const gcCode1 = purchaseRes.body.data.giftCard.code;

      let wallet = await Wallet.findOne({ user: buyerUser._id });
      expect(wallet.balance).toBe(150);

      // Check balance
      const balRes = await request(app)
        .get(`/api/v1/gift-cards/balance/${gcCode1}`)
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(balRes.status).toBe(200);
      expect(balRes.body.data.balance).toBe(50);

      // Redeem $50 gift card into wallet -> balance returns to 200
      const redeemRes = await request(app)
        .post('/api/v1/gift-cards/redeem-to-wallet')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ code: gcCode1 });
      expect(redeemRes.status).toBe(200);
      expect(redeemRes.body.data.redeemedAmount).toBe(50);

      wallet = await Wallet.findOne({ user: buyerUser._id });
      expect(wallet.balance).toBe(200);

      // Admin issues $150 gift card and buyer applies it directly at checkout
      const adminGc = await request(app)
        .post('/api/v1/gift-cards/admin')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 150 });
      expect(adminGc.status).toBe(201);
      const gcCode2 = adminGc.body.data.giftCard.code;

      const product = await Product.create({
        name: 'Studio Headphones',
        description: 'Open-back reference headphones for mixing and mastering.',
        price: 100,
        category: category._id,
        seller: adminUser._id,
        stock: 10,
        isPublished: true,
      });

      // Order total = 100 + 10 shipping + 10 default tax = 120 -> fully covered by $150 gift card!
      const orderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress: caAddress,
          paymentMethod: 'card',
          giftCardCode: gcCode2,
        });
      expect(orderRes.status).toBe(201);
      expect(orderRes.body.data.order.giftCard.amount).toBe(120);
      expect(orderRes.body.data.order.totalPrice).toBe(0);
      expect(orderRes.body.data.order.isPaid).toBe(true);

      // Remaining gift card balance should be $30
      const remBal = await request(app)
        .get(`/api/v1/gift-cards/balance/${gcCode2}`)
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(remBal.body.data.balance).toBe(30);
    });

    it('awards loyalty points on delivery, upgrades tier, redeems to wallet, and claws back on return refund', async () => {
      const product = await Product.create({
        name: 'Audio Interface 8x8',
        description: 'Rackmount 8-channel Thunderbolt audio interface with preamps.',
        price: 1000,
        category: category._id,
        seller: adminUser._id,
        stock: 10,
        isPublished: true,
      });

      await walletService.creditWallet({
        userId: buyerUser._id,
        amount: 2000,
        source: WALLET_TX_SOURCE.ADMIN_ADJUSTMENT,
        description: 'Seed wallet',
      });

      // Place paid order for $1000
      const orderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress: caAddress,
          paymentMethod: 'wallet',
        });
      expect(orderRes.status).toBe(201);
      const orderId = orderRes.body.data.order._id;

      // Ship then deliver
      await request(app)
        .patch(`/api/v1/orders/admin/${orderId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'shipped' });
      await request(app)
        .patch(`/api/v1/orders/admin/${orderId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'delivered' });

      // Wait briefly for async loyalty award
      await new Promise((r) => setTimeout(r, 150));

      const loyaltyRes = await request(app)
        .get('/api/v1/loyalty')
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(loyaltyRes.status).toBe(200);
      expect(loyaltyRes.body.data.account.pointsBalance).toBe(1000);
      expect(loyaltyRes.body.data.account.tier).toBe('silver');

      // Redeem 500 points -> $5.00 wallet credit
      const redeemRes = await request(app)
        .post('/api/v1/loyalty/redeem')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ points: 500 });
      expect(redeemRes.status).toBe(200);
      expect(redeemRes.body.data.creditDollars).toBe(5);
      expect(redeemRes.body.data.account.pointsBalance).toBe(500);

      // Return item and refund -> claws back up to available points (500)
      const retReq = await request(app)
        .post(`/api/v1/orders/${orderId}/returns`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ productId: product._id.toString(), quantity: 1, reason: 'changed_mind' }],
        });
      expect(retReq.status).toBe(201);

      await request(app)
        .post(`/api/v1/returns/${retReq.body.data.return._id}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ refundTo: 'wallet' });

      const afterRefundAcc = await LoyaltyAccount.findOne({ user: buyerUser._id });
      expect(afterRefundAcc.pointsBalance).toBe(0);
    });

    it('applies active flash sales with per-user & quota limits and supports product bundles', async () => {
      const p1 = await Product.create({
        name: 'Dynamic Vocal Mic',
        description: 'Cardioid dynamic vocal microphone for stage and podcast.',
        price: 150,
        category: category._id,
        seller: adminUser._id,
        stock: 20,
        isPublished: true,
      });
      const p2 = await Product.create({
        name: 'Boom Arm Stand',
        description: 'Heavy-duty articulated desk boom arm for studio microphones.',
        price: 50,
        category: category._id,
        seller: adminUser._id,
        stock: 20,
        isPublished: true,
      });

      // Create active Flash Sale (p1 at $99, maxQuantityPerUser: 2, totalQuota: 3)
      const saleRes = await request(app)
        .post('/api/v1/flash-sales')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Weekend Mic Drop',
          startsAt: new Date(Date.now() - 60_000).toISOString(),
          endsAt: new Date(Date.now() + 3600_000).toISOString(),
          items: [
            {
              product: p1._id.toString(),
              salePrice: 99,
              maxQuantityPerUser: 2,
              totalQuota: 3,
            },
          ],
        });
      expect(saleRes.status).toBe(201);

      const activeRes = await request(app).get('/api/v1/flash-sales/active');
      expect(activeRes.status).toBe(200);
      expect(activeRes.body.data.flashSales).toHaveLength(1);

      // Ordering qty 3 exceeds maxQuantityPerUser (2) -> rejected with 400
      const exceedRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: p1._id.toString(), quantity: 3 }],
          shippingAddress: caAddress,
          paymentMethod: 'cod',
        });
      expect(exceedRes.status).toBe(400);

      // Ordering qty 2 uses flash sale price $99 -> itemsPrice = $198
      const okOrder = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: p1._id.toString(), quantity: 2 }],
          shippingAddress: caAddress,
          paymentMethod: 'cod',
        });
      expect(okOrder.status).toBe(201);
      expect(okOrder.body.data.order.itemsPrice).toBe(198);

      // Create Product Bundle (p1 + p2 normally $200, bundlePrice $160 -> 20% savings)
      const bundleRes = await request(app)
        .post('/api/v1/bundles')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Podcast Starter Bundle',
          description: 'Complete vocal mic and boom arm starter pack.',
          items: [
            { product: p1._id.toString(), quantity: 1 },
            { product: p2._id.toString(), quantity: 1 },
          ],
          bundlePrice: 160,
        });
      expect(bundleRes.status).toBe(201);
      expect(bundleRes.body.data.bundle.regularTotal).toBe(200);
      expect(bundleRes.body.data.bundle.savingsPercent).toBe(20);

      // Add bundle to cart
      const addBundleRes = await request(app)
        .post(`/api/v1/bundles/${bundleRes.body.data.bundle._id}/add-to-cart`)
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(addBundleRes.status).toBe(200);
      expect(addBundleRes.body.data.cart.items).toHaveLength(2);
    });
  });

  // ── Phase 7: Multi-Currency, Regional Tax & i18n Localization ───────────────

  describe('Phase 7: Multi-Currency, Regional Tax Rules & i18n Localization', () => {
    it('supports currency rates/conversion, localized product/category responses, and regional tax rules', async () => {
      // Update EUR rate to 0.90 for deterministic assertion
      const rateRes = await request(app)
        .put('/api/v1/currencies/admin/EUR')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ rate: 0.9, name: 'Euro', symbol: '€' });
      expect(rateRes.status).toBe(200);

      const convRes = await request(app).get(
        '/api/v1/currencies/convert?amount=100&from=USD&to=EUR'
      );
      expect(convRes.status).toBe(200);
      expect(convRes.body.data.conversion.convertedAmount).toBe(90);

      // Create localized product
      const product = await Product.create({
        name: 'Wireless Studio Speaker',
        description: 'Compact studio monitor speaker with Bluetooth connectivity.',
        price: 100,
        category: category._id,
        seller: adminUser._id,
        stock: 10,
        isPublished: true,
        translations: {
          es: {
            name: 'Altavoz de Estudio Inalámbrico',
            description: 'Monitor de estudio compacto con conectividad Bluetooth.',
          },
        },
      });

      // Fetch product with ?lang=es&currency=EUR
      const prodRes = await request(app).get(
        `/api/v1/products/${product._id}?lang=es&currency=EUR`
      );
      expect(prodRes.status).toBe(200);
      expect(prodRes.body.data.product.name).toBe('Altavoz de Estudio Inalámbrico');
      expect(prodRes.body.data.product.displayCurrency).toBe('EUR');
      expect(prodRes.body.data.product.displayPrice).toBe(90);

      // Fetch categories with ?lang=es
      const catRes = await request(app).get('/api/v1/categories?lang=es');
      expect(catRes.status).toBe(200);
      expect(catRes.body.data.categories[0].name).toBe('Estudio de Audio');

      // Configure regional tax rules: US/CA -> 8.25%, GB -> 20% VAT
      await request(app)
        .post('/api/v1/tax-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ country: 'US', state: 'CA', name: 'California Sales Tax', rate: 0.0825 });

      await request(app)
        .post('/api/v1/tax-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ country: 'GB', name: 'UK VAT', rate: 0.2 });

      // Shipping quote with CA address & EUR currency
      const quoteRes = await request(app)
        .post('/api/v1/orders/shipping-quote?currency=EUR')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress: { country: 'US', state: 'CA' },
          shippingMethod: 'standard',
        });
      expect(quoteRes.status).toBe(200);
      expect(quoteRes.body.data.taxPrice).toBe(8.25);
      expect(quoteRes.body.data.taxDetails.ruleName).toBe('California Sales Tax');
      expect(quoteRes.body.data.totalPrice).toBe(118.25);
      expect(quoteRes.body.data.displayTotals.currency).toBe('EUR');

      // Place order to GB -> applies 20% UK VAT + $25 international standard shipping
      const gbOrder = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: product._id.toString(), quantity: 1 }],
          shippingAddress: {
            street: '10 Downing St',
            city: 'London',
            state: 'LDN',
            zip: 'SW1A 2AA',
            country: 'GB',
            phone: '+442079460958',
          },
          paymentMethod: 'cod',
        });
      expect(gbOrder.status).toBe(201);
      expect(gbOrder.body.data.order.taxPrice).toBe(20);
      expect(gbOrder.body.data.order.shippingPrice).toBe(25);
      expect(gbOrder.body.data.order.totalPrice).toBe(145);
    });
  });
});
