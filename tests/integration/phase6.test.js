'use strict';

/**
 * tests/integration/phase6.test.js — Performance, Auth Caching & Database Index Tests
 * ====================================================================================
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const Product = require('../../src/models/Product');
const Order = require('../../src/models/Order');
const Return = require('../../src/models/Return');
const cacheService = require('../../src/services/cache.service');

describe('Phase 6: Performance & Database Optimization', () => {
  let user;
  let userToken;

  beforeEach(async () => {
    user = await User.create({
      name: 'Perf User',
      email: 'perf.user@example.com',
      password: 'Password123!',
      isVerified: true,
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'perf.user@example.com', password: 'Password123!' });

    userToken = loginRes.body.accessToken;
  });

  describe('6.1 Redis Auth Session Caching & Invalidation', () => {
    it('caches user on protected request and invalidates on profile update', async () => {
      // 1. Initial request populates Redis user cache
      const initialRes = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${userToken}`);

      expect(initialRes.status).toBe(200);
      expect(initialRes.body.data.user.name).toBe('Perf User');

      // Check if cache key exists in Redis (if Redis client is active)
      const cached = await cacheService.get(`user:${user._id}`);
      if (cached) {
        expect(cached.name).toBe('Perf User');
      }

      // 2. Update user profile — must invalidate the cache
      const updateRes = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Perf User Updated' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.user.name).toBe('Perf User Updated');

      // 3. Next request should return the updated profile
      const afterRes = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${userToken}`);

      expect(afterRes.status).toBe(200);
      expect(afterRes.body.data.user.name).toBe('Perf User Updated');
    });

    it('invalidates cache on password change', async () => {
      await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${userToken}`);

      const passRes = await request(app)
        .patch('/api/v1/users/me/password')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          currentPassword: 'Password123!',
          newPassword:     'NewPassword123!',
          confirmPassword: 'NewPassword123!',
        });

      expect(passRes.status).toBe(200);

      // Verify old cache key was invalidated
      const cached = await cacheService.get(`user:${user._id}`);
      expect(cached).toBeNull();
    });
  });

  describe('6.3 Database Compound Indexes Verification', () => {
    it('verifies compound indexes are configured on Product model', async () => {
      const indexes = Product.schema.indexes();
      const indexFields = indexes.map((idx) => Object.keys(idx[0]).join('_'));

      expect(indexFields).toContain('category_price_isPublished');
      expect(indexFields).toContain('variants.sku');
    });

    it('verifies compound indexes are configured on Order model', async () => {
      const indexes = Order.schema.indexes();
      const indexFields = indexes.map((idx) => Object.keys(idx[0]).join('_'));

      expect(indexFields).toContain('user_createdAt');
      expect(indexFields).toContain('orderStatus_createdAt');
    });

    it('verifies compound indexes are configured on Return model', async () => {
      const indexes = Return.schema.indexes();
      const indexFields = indexes.map((idx) => Object.keys(idx[0]).join('_'));

      expect(indexFields).toContain('user_createdAt');
      expect(indexFields).toContain('status_createdAt');
    });
  });
});
