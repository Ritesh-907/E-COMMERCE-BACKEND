'use strict';

/**
 * tests/integration/phase11.test.js — Phase 3 Multi-Vendor Marketplace Tests
 * ============================================================================
 * Covers:
 *   1. Seller Onboarding, KYC Verification, Role Promotion & Public Storefronts
 *   2. Multi-Vendor Order Splitting into Seller-Scoped SubOrders & Parent Status Sync
 *   3. Commission Ledger, Seller Payout Requests & Admin Approval/Rejection
 *   4. Seller-Scoped Dashboard Analytics
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');
const Order = require('../../src/models/Order');
const SubOrder = require('../../src/models/SubOrder');
const SellerProfile = require('../../src/models/SellerProfile');
const Wallet = require('../../src/models/Wallet');
const walletService = require('../../src/services/wallet.service');
const { WALLET_TX_SOURCE } = require('../../src/utils/enums');

describe('Phase 3 Updates: Multi-Vendor Marketplace', () => {
  let buyerUser;
  let buyerToken;
  let sellerAUser;
  let sellerAToken;
  let sellerBUser;
  let sellerBToken;
  let adminUser;
  let adminToken;
  let category;

  const shippingAddress = {
    street: '789 Commerce Ave',
    city: 'Seattle',
    state: 'WA',
    zip: '98101',
    country: 'US',
    phone: '+12065550199',
  };

  beforeEach(async () => {
    buyerUser = await User.create({
      name: 'Buyer One',
      email: 'buyer.p11@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });
    buyerToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'buyer.p11@example.com', password: 'Password123!' })
    ).body.accessToken;

    sellerAUser = await User.create({
      name: 'Vendor Alpha',
      email: 'alpha.p11@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });
    sellerAToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'alpha.p11@example.com', password: 'Password123!' })
    ).body.accessToken;

    sellerBUser = await User.create({
      name: 'Vendor Beta',
      email: 'beta.p11@example.com',
      password: 'Password123!',
      role: 'seller',
      isVerified: true,
    });
    sellerBToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'beta.p11@example.com', password: 'Password123!' })
    ).body.accessToken;

    adminUser = await User.create({
      name: 'Admin Phase3',
      email: 'admin.p11@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });
    adminToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'admin.p11@example.com', password: 'Password123!' })
    ).body.accessToken;

    category = await Category.create({
      name: 'Marketplace Gear',
      description: 'Multi-vendor catalog items',
    });
  });

  // ── 1. Onboarding & Storefronts ─────────────────────────────────────────────

  describe('1. Seller Onboarding & Public Storefronts', () => {
    it('allows user to apply, admin to approve and promote role, and exposes public storefront', async () => {
      // Apply as seller
      const applyRes = await request(app)
        .post('/api/v1/sellers/apply')
        .set('Authorization', `Bearer ${sellerAToken}`)
        .send({
          storeName: 'Alpha Crafts Studio',
          description: 'Handcrafted electronics and custom desk gear.',
          supportEmail: 'support@alphacrafts.example.com',
        });

      expect(applyRes.status).toBe(201);
      const profileId = applyRes.body.data.profile._id;
      expect(applyRes.body.data.profile.verificationStatus).toBe('pending');
      expect(applyRes.body.data.profile.slug).toBe('alpha-crafts-studio');

      // Pending storefront is NOT listed publicly
      const publicBefore = await request(app).get('/api/v1/sellers');
      expect(publicBefore.status).toBe(200);
      expect(publicBefore.body.data).toHaveLength(0);

      // Admin approves with 15% commission rate
      const verifyRes = await request(app)
        .patch(`/api/v1/sellers/admin/${profileId}/verify`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'approved', commissionRate: 0.15 });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.profile.verificationStatus).toBe('approved');
      expect(verifyRes.body.data.profile.commissionRate).toBe(0.15);

      // User role was promoted to 'seller'
      const updatedUser = await User.findById(sellerAUser._id);
      expect(updatedUser.role).toBe('seller');

      // Approved storefront appears in public listing and by slug
      const publicAfter = await request(app).get('/api/v1/sellers');
      expect(publicAfter.status).toBe(200);
      expect(publicAfter.body.data).toHaveLength(1);

      const detailRes = await request(app).get('/api/v1/sellers/alpha-crafts-studio');
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.storefront.storeName).toBe('Alpha Crafts Studio');
    });
  });

  // ── 2. Order Splitting, Fulfillment, Commissions, Payouts & Analytics ───────

  describe('2. Sub-Order Splitting, Commissions, Payouts & Analytics', () => {
    let prodA;
    let prodB;
    let profileA;
    let profileB;

    beforeEach(async () => {
      // Promote Seller A and create approved profiles for both Seller A (15%) & Seller B (10%)
      await User.findByIdAndUpdate(sellerAUser._id, { role: 'seller' });
      // Re-login sellerA so JWT/role is consistent if needed (auth middleware loads user from DB)
      profileA = await SellerProfile.create({
        user: sellerAUser._id,
        storeName: 'Alpha Tech',
        verificationStatus: 'approved',
        commissionRate: 0.15,
        stripeAccountId: 'acct_alpha_123',
      });
      profileB = await SellerProfile.create({
        user: sellerBUser._id,
        storeName: 'Beta Audio',
        verificationStatus: 'approved',
        commissionRate: 0.10,
      });

      prodA = await Product.create({
        name: 'Alpha Keycap Set',
        description: 'Double-shot PBT mechanical keycap set for custom keyboards.',
        price: 100,
        category: category._id,
        seller: sellerAUser._id,
        stock: 3, // <= LOW_STOCK_THRESHOLD (5) so it also shows in lowStockProducts
        isPublished: true,
      });

      prodB = await Product.create({
        name: 'Beta Condenser Mic',
        description: 'Cardioid USB/XLR studio condenser microphone.',
        price: 200,
        category: category._id,
        seller: sellerBUser._id,
        stock: 20,
        isPublished: true,
      });

      await walletService.creditWallet({
        userId: buyerUser._id,
        amount: 1000,
        source: WALLET_TX_SOURCE.ADMIN_ADJUSTMENT,
        description: 'Seed buyer wallet',
      });
    });

    it('splits multi-vendor orders, credits earnings on delivery, processes payouts, and computes seller analytics', async () => {
      // Buyer places single order with items from both Seller A ($100 x 2 = $200) and Seller B ($200 x 1 = $200)
      const orderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [
            { product: prodA._id.toString(), quantity: 2 },
            { product: prodB._id.toString(), quantity: 1 },
          ],
          shippingAddress,
          paymentMethod: 'wallet',
        });

      expect(orderRes.status).toBe(201);
      const parentOrder = orderRes.body.data.order;
      expect(orderRes.body.data.subOrders).toHaveLength(2);

      // Verify Seller A & Seller B SubOrders and commissions
      const subA = await SubOrder.findOne({ parentOrder: parentOrder._id, seller: sellerAUser._id });
      const subB = await SubOrder.findOne({ parentOrder: parentOrder._id, seller: sellerBUser._id });

      expect(subA.itemsSubtotal).toBe(200);
      expect(subA.commissionAmount).toBe(30); // 15% of 200
      expect(subA.sellerNetAmount).toBe(170);
      expect(subA.fulfillmentStatus).toBe('processing');

      expect(subB.itemsSubtotal).toBe(200);
      expect(subB.commissionAmount).toBe(20); // 10% of 200
      expect(subB.sellerNetAmount).toBe(180);

      // Cross-seller isolation: Seller A cannot view or update Seller B's sub-order
      const crossView = await request(app)
        .get(`/api/v1/sellers/me/orders/${subB._id}`)
        .set('Authorization', `Bearer ${sellerAToken}`);
      expect(crossView.status).toBe(403);

      // Seller A ships and delivers their sub-order
      const shipA = await request(app)
        .patch(`/api/v1/sellers/me/orders/${subA._id}/status`)
        .set('Authorization', `Bearer ${sellerAToken}`)
        .send({ status: 'shipped', trackingNumber: 'TRK-ALPHA-001' });
      expect(shipA.status).toBe(200);
      expect(shipA.body.data.subOrder.trackingNumber).toBe('TRK-ALPHA-001');

      const delivA = await request(app)
        .patch(`/api/v1/sellers/me/orders/${subA._id}/status`)
        .set('Authorization', `Bearer ${sellerAToken}`)
        .send({ status: 'delivered' });
      expect(delivA.status).toBe(200);

      // Seller A earned $170, parent order still processing until Seller B delivers
      let freshProfileA = await SellerProfile.findById(profileA._id);
      expect(freshProfileA.payoutBalance).toBe(170);
      expect(freshProfileA.totalEarnings).toBe(170);

      let freshParent = await Order.findById(parentOrder._id);
      expect(freshParent.orderStatus).toBe('processing');

      // Seller B ships and delivers -> parent order automatically transitions to delivered!
      await request(app)
        .patch(`/api/v1/sellers/me/orders/${subB._id}/status`)
        .set('Authorization', `Bearer ${sellerBToken}`)
        .send({ status: 'shipped', trackingNumber: 'TRK-BETA-001' });

      await request(app)
        .patch(`/api/v1/sellers/me/orders/${subB._id}/status`)
        .set('Authorization', `Bearer ${sellerBToken}`)
        .send({ status: 'delivered' });

      freshParent = await Order.findById(parentOrder._id);
      expect(freshParent.orderStatus).toBe('delivered');
      expect(freshParent.isDelivered).toBe(true);

      // Seller A analytics
      const analyticsRes = await request(app)
        .get('/api/v1/sellers/me/analytics')
        .set('Authorization', `Bearer ${sellerAToken}`);
      expect(analyticsRes.status).toBe(200);
      expect(analyticsRes.body.data.analytics.summary.grossRevenue).toBe(200);
      expect(analyticsRes.body.data.analytics.summary.totalCommission).toBe(30);
      expect(analyticsRes.body.data.analytics.summary.netEarnings).toBe(170);
      expect(analyticsRes.body.data.analytics.summary.availableBalance).toBe(170);
      expect(analyticsRes.body.data.analytics.lowStockProducts.length).toBeGreaterThanOrEqual(1);

      // Payout request exceeding balance fails (400)
      const overPayout = await request(app)
        .post('/api/v1/sellers/me/payouts')
        .set('Authorization', `Bearer ${sellerAToken}`)
        .send({ amount: 500, destination: 'stripe_connect' });
      expect(overPayout.status).toBe(400);

      // Request $100 payout to wallet and $50 payout to stripe_connect (which admin rejects)
      const payout1 = await request(app)
        .post('/api/v1/sellers/me/payouts')
        .set('Authorization', `Bearer ${sellerAToken}`)
        .send({ amount: 100, destination: 'wallet', notes: 'Deposit to store credit' });
      expect(payout1.status).toBe(201);
      expect(payout1.body.data.availableBalance).toBe(70);

      const payout2 = await request(app)
        .post('/api/v1/sellers/me/payouts')
        .set('Authorization', `Bearer ${sellerAToken}`)
        .send({ amount: 50, destination: 'stripe_connect' });
      expect(payout2.status).toBe(201);
      expect(payout2.body.data.availableBalance).toBe(20);

      // Admin approves payout1 (wallet) -> Seller A's wallet receives $100
      const approveRes = await request(app)
        .patch(`/api/v1/sellers/admin/payouts/${payout1.body.data.payout._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'approve', adminNote: 'Approved' });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.payout.status).toBe('paid');

      const sellerAWallet = await Wallet.findOne({ user: sellerAUser._id });
      expect(sellerAWallet.balance).toBe(100);

      // Admin rejects payout2 -> $50 returned to Seller A payoutBalance (20 + 50 = 70)
      const rejectRes = await request(app)
        .patch(`/api/v1/sellers/admin/payouts/${payout2.body.data.payout._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'reject', adminNote: 'Verify bank details' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.payout.status).toBe('rejected');

      freshProfileA = await SellerProfile.findById(profileA._id);
      expect(freshProfileA.payoutBalance).toBe(70);
      expect(freshProfileA.totalPaidOut).toBe(100);
    });

    it('reverses pending SubOrders when parent order is cancelled', async () => {
      const orderRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          items: [{ product: prodA._id.toString(), quantity: 1 }],
          shippingAddress,
          paymentMethod: 'wallet',
        });
      expect(orderRes.status).toBe(201);
      const orderId = orderRes.body.data.order._id;

      const cancelRes = await request(app)
        .patch(`/api/v1/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ reason: 'Ordered by mistake' });
      expect(cancelRes.status).toBe(200);

      const subA = await SubOrder.findOne({ parentOrder: orderId });
      expect(subA.fulfillmentStatus).toBe('cancelled');
      expect(subA.payoutStatus).toBe('reversed');
    });
  });
});
