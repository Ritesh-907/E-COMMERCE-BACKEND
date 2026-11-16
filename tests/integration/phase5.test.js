'use strict';

/**
 * tests/integration/phase5.test.js — Phase 5: Product Variants & Return Workflow Tests
 * ====================================================================================
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');
const Order = require('../../src/models/Order');
const Return = require('../../src/models/Return');
const orderService = require('../../src/services/order.service');

describe('Phase 5: Missing Feature Domains', () => {
  let customerToken;
  let adminToken;
  let customerUser;
  let adminUser;
  let categoryId;

  beforeEach(async () => {
    // 1. Create customer
    customerUser = await User.create({
      name: 'Customer Alice',
      email: 'alice.phase5@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });

    const custLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'alice.phase5@example.com', password: 'Password123!' });
    customerToken = custLogin.body.accessToken;

    // 2. Create admin
    adminUser = await User.create({
      name: 'Admin Bob',
      email: 'bob.phase5@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'bob.phase5@example.com', password: 'Password123!' });
    adminToken = adminLogin.body.accessToken;

    // 3. Create category
    const cat = await Category.create({
      name: 'Apparel',
      description: 'Clothing and apparel',
    });
    categoryId = cat._id;
  });

  describe('5.1 Product Variants & Multi-SKU Matrix', () => {
    it('creates and retrieves a product with multi-attribute variants', async () => {
      const res = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Classic Oxford Shirt',
          description: 'Premium cotton classic Oxford button-down shirt with regular fit.',
          price: 59.99,
          category: categoryId.toString(),
          stock: 45,
          sku: 'SHIRT-MAIN',
          brand: 'OxfordCo',
          variants: [
            {
              sku: 'SHIRT-BLU-M',
              attributes: { size: 'M', color: 'Blue' },
              price: 59.99,
              stock: 20,
            },
            {
              sku: 'SHIRT-BLU-L',
              attributes: { size: 'L', color: 'Blue' },
              price: 64.99,
              stock: 25,
            },
          ],
        });

      expect([200, 201]).toContain(res.status);
      const product = res.body.data.product || res.body.data;
      expect(product.variants).toHaveLength(2);
      expect(product.variants[0].sku).toBe('SHIRT-BLU-M');
      expect(product.variants[1].price).toBe(64.99);
    });

    it('decrements and restores specific variant stock on order lifecycle', async () => {
      const product = await Product.create({
        name: 'Running Shoes Pro',
        description: 'Lightweight cushioned performance running shoes with breathable mesh.',
        price: 120.0,
        category: categoryId,
        seller: adminUser._id,
        stock: 50,
        isPublished: true,
        variants: [
          {
            sku: 'SHOE-BLK-42',
            attributes: { size: '42', color: 'Black' },
            price: 120.0,
            stock: 15,
          },
          {
            sku: 'SHOE-BLK-44',
            attributes: { size: '44', color: 'Black' },
            price: 125.0,
            stock: 10,
          },
        ],
      });

      const variantId = product.variants[0]._id;

      // Decrement stock for variant
      await orderService.decrementStock([
        {
          product: product._id,
          variantId: variantId,
          quantity: 3,
        },
      ]);

      const updatedProd = await Product.findById(product._id);
      const updatedVariant = updatedProd.variants.id(variantId);
      expect(updatedVariant.stock).toBe(12); // 15 - 3
      expect(updatedProd.stock).toBe(47); // 50 - 3

      // Restore stock for variant
      await orderService.restoreStock([
        {
          product: product._id,
          variantId: variantId,
          quantity: 3,
        },
      ]);

      const restoredProd = await Product.findById(product._id);
      const restoredVariant = restoredProd.variants.id(variantId);
      expect(restoredVariant.stock).toBe(15);
      expect(restoredProd.stock).toBe(50);
    });
  });

  describe('5.2 Returns & Refunds Workflow', () => {
    let order;
    let sampleProduct;

    beforeEach(async () => {
      sampleProduct = await Product.create({
        name: 'Wireless Ergonomic Keyboard',
        description: 'Split design mechanical keyboard with wrist rest and Bluetooth 5.0.',
        price: 150.0,
        category: categoryId,
        seller: adminUser._id,
        stock: 20,
        isPublished: true,
      });

      order = await Order.create({
        orderNumber: 'ORD-TEST-1001',
        user: customerUser._id,
        items: [
          {
            product: sampleProduct._id,
            name: sampleProduct.name,
            price: 150.0,
            quantity: 2,
            subtotal: 300.0,
          },
        ],
        shippingAddress: {
          street: '123 Test St',
          city: 'TechCity',
          state: 'CA',
          zip: '94016',
          country: 'US',
        },
        paymentMethod: 'card',
        paymentStatus: 'paid',
        paymentResult: {
          id: 'pi_test_mock_123456789',
          status: 'succeeded',
        },
        orderStatus: 'delivered',
        itemsPrice: 300.0,
        shippingPrice: 0,
        taxPrice: 24.0,
        totalPrice: 324.0,
      });
    });

    it('allows a customer to create a return request for delivered order items', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${order._id}/returns`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [
            {
              productId: sampleProduct._id.toString(),
              quantity: 1,
              reason: 'defective',
            },
          ],
          customerNote: 'Key switches on row 2 are not registering.',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.success).toBe(true);
      const returnDoc = res.body.data.return;
      expect(returnDoc.returnNumber).toBeDefined();
      expect(returnDoc.refundAmount).toBe(150.0);
      expect(returnDoc.status).toBe('requested');
    });

    it('allows admin to list, approve, and process refund on return', async () => {
      // 1. Create return
      const returnDoc = await Return.create({
        order: order._id,
        user: customerUser._id,
        items: [
          {
            product: sampleProduct._id,
            name: sampleProduct.name,
            quantity: 1,
            price: 150.0,
            subtotal: 150.0,
            reason: 'changed_mind',
          },
        ],
        refundAmount: 150.0,
        status: 'requested',
      });

      // 2. Admin lists returns
      const listRes = await request(app)
        .get('/api/v1/returns')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.returns.length).toBeGreaterThanOrEqual(1);

      // 3. Admin updates status to approved
      const statusRes = await request(app)
        .patch(`/api/v1/returns/${returnDoc._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'approved',
          adminNote: 'Return authorization granted. RMA package slip emailed.',
        });

      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.return.status).toBe('approved');

      // 4. Admin processes refund (restores stock + sets refunded status)
      const initialStock = sampleProduct.stock; // 20
      const refundRes = await request(app)
        .post(`/api/v1/returns/${returnDoc._id}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ adminNote: 'Refund processed to original payment method.' });

      expect(refundRes.status).toBe(200);
      expect(refundRes.body.data.return.status).toBe('refunded');
      expect(refundRes.body.data.return.refundedAt).toBeDefined();

      // Verify inventory was restored
      const updatedProd = await Product.findById(sampleProduct._id);
      expect(updatedProd.stock).toBe(initialStock + 1); // 20 + 1 = 21
    });

    it('rejects return creation for non-delivered/ineligible order', async () => {
      const pendingOrder = await Order.create({
        orderNumber: 'ORD-PENDING-99',
        user: customerUser._id,
        items: [
          {
            product: sampleProduct._id,
            name: sampleProduct.name,
            price: 150.0,
            quantity: 1,
            subtotal: 150.0,
          },
        ],
        shippingAddress: {
          street: '123 Test St',
          city: 'TechCity',
          state: 'CA',
          zip: '94016',
          country: 'US',
        },
        paymentMethod: 'card',
        orderStatus: 'pending',
        totalPrice: 150.0,
      });

      const res = await request(app)
        .post(`/api/v1/orders/${pendingOrder._id}/returns`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: sampleProduct._id.toString(), quantity: 1 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });
});
