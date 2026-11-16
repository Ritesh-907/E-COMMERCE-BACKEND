'use strict';

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Category = require('../../src/models/Category');
const Product = require('../../src/models/Product');

describe('Product Integration Tests', () => {
  let adminToken;
  let categoryId;
  let sampleProduct;

  beforeEach(async () => {
    // Create admin user
    const admin = await User.create({
      name: 'Admin User',
      email: 'admin.prod@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin.prod@example.com', password: 'Password123!' });

    adminToken = loginRes.body.accessToken || loginRes.body.data?.accessToken;

    // Create Category
    const category = await Category.create({
      name: 'Electronics',
      description: 'Gadgets and electronic equipment',
    });
    categoryId = category._id;

    // Create Sample Product
    sampleProduct = await Product.create({
      name: 'Pro Wireless Headphones',
      description: 'High-fidelity noise-cancelling over-ear wireless headphones.',
      price: 199.99,
      category: categoryId,
      seller: admin._id,
      stock: 50,
      sku: 'HEAD-001',
      brand: 'AudioTech',
      isPublished: true,
    });
  });

  describe('GET /api/v1/products', () => {
    it('should return a list of products', async () => {
      const res = await request(app).get('/api/v1/products');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].name).toBe('Pro Wireless Headphones');
    });

    it('should search products by search term', async () => {
      const res = await request(app).get('/api/v1/products?search=Wireless');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('GET /api/v1/products/:id', () => {
    it('should return a single product by ID', async () => {
      const res = await request(app).get(`/api/v1/products/${sampleProduct._id}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const prod = res.body.data.product || res.body.data;
      expect(prod._id).toBe(sampleProduct._id.toString());
      expect(prod.price).toBe(199.99);
    });

    it('should return 404 for non-existent product ID', async () => {
      const fakeId = '507f1f77bcf86cd799439011';
      const res = await request(app).get(`/api/v1/products/${fakeId}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/products', () => {
    it('should require authentication', async () => {
      const res = await request(app)
        .post('/api/v1/products')
        .send({
          name: 'Gaming Mouse',
          description: 'High-DPI precision optical RGB gaming mouse with programmable keys.',
          price: 49.99,
          category: categoryId,
        });

      expect(res.status).toBe(401);
    });

    it('should allow admin to create a product', async () => {
      const res = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Ultra Mechanical Keyboard',
          description: 'Tactile mechanical switches with customizable RGB per-key backlighting.',
          price: 129.99,
          category: categoryId.toString(),
          stock: 30,
          sku: 'KB-001',
          brand: 'MechPro',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.success).toBe(true);
      const created = res.body.data.product || res.body.data;
      expect(created.name).toBe('Ultra Mechanical Keyboard');
      expect(created.slug).toBe('ultra-mechanical-keyboard');
    });
  });
});
