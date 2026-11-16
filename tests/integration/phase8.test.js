'use strict';

/**
 * tests/integration/phase8.test.js — API Modernization, Webhooks & Audit Trail Tests
 * ==================================================================================
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');
const AuditLog = require('../../src/models/AuditLog');
const WebhookSubscription = require('../../src/models/WebhookSubscription');
const webhookService = require('../../src/services/webhook.service');

describe('Phase 8: API Modernization', () => {
  let customerUser;
  let customerToken;
  let adminUser;
  let adminToken;

  beforeEach(async () => {
    // 1. Regular User
    customerUser = await User.create({
      name: 'Customer Phase8',
      email: 'customer.p8@example.com',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
    });

    const custLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'customer.p8@example.com', password: 'Password123!' });
    customerToken = custLoginRes.body.accessToken;

    // 2. Admin User
    adminUser = await User.create({
      name: 'Admin Phase8',
      email: 'admin.p8@example.com',
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin.p8@example.com', password: 'Password123!' });
    adminToken = adminLoginRes.body.accessToken;
  });

  // ── 8.1 API Deprecation & Sunset Headers ────────────────────────────────────

  describe('8.1 API Deprecation & RFC 8594 Sunset Headers', () => {
    it('sets Deprecation, Sunset, and Link headers on deprecated endpoints', async () => {
      const res = await request(app).get('/api/v1/health/deep');

      expect(res.status).toBe(200);
      expect(res.headers).toHaveProperty('deprecation');
      expect(res.headers.deprecation).toBe('true');
      expect(res.headers).toHaveProperty('sunset');
      expect(res.headers.sunset).toBe('Fri, 01 Jan 2027 00:00:00 GMT');
      expect(res.headers).toHaveProperty('link');
      expect(res.headers.link).toContain('rel="successor-version"');
      expect(res.headers.link).toContain('/api/v1/health/ready');
    });
  });

  // ── 8.2 Outbound Webhook Delivery System ───────────────────────────────────

  describe('8.2 Outbound Webhook Delivery System', () => {
    it('generates a 64-char hex HMAC secret and signs payloads accurately', () => {
      const secret = webhookService.generateSecret();
      expect(typeof secret).toBe('string');
      expect(secret.length).toBe(64);

      const payload = { event: 'order.created', data: { id: 'order_123' } };
      const signature = webhookService.signPayload(secret, payload);
      expect(signature).toMatch(/^sha256=[a-f0-9]{64}$/);

      const isValid = webhookService.verifySignature(secret, payload, signature);
      expect(isValid).toBe(true);

      const isInvalid = webhookService.verifySignature(secret, payload, 'sha256=invalid');
      expect(isInvalid).toBe(false);
    });

    it('allows a user to create, list, inspect, update, and delete webhook subscriptions', async () => {
      // 1. Create Webhook Subscription
      const createRes = await request(app)
        .post('/api/v1/webhooks')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          url: 'https://example.com/webhook/endpoint',
          events: ['order.created', 'order.paid'],
          description: 'Production Order Webhook',
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.success).toBe(true);
      expect(createRes.body.data).toHaveProperty('_id');
      expect(createRes.body.data.url).toBe('https://example.com/webhook/endpoint');
      expect(createRes.body.data.secret).toBeDefined();
      expect(createRes.body.data.events).toEqual(['order.created', 'order.paid']);

      const webhookId = createRes.body.data._id;

      // 2. List Webhooks for authenticated user
      const listRes = await request(app)
        .get('/api/v1/webhooks')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.count).toBe(1);
      expect(listRes.body.pagination.total).toBe(1);

      // 3. Get Webhook by ID
      const getRes = await request(app)
        .get(`/api/v1/webhooks/${webhookId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(getRes.status).toBe(200);
      expect(getRes.body.data._id).toBe(webhookId);

      // 4. Update Webhook Subscription
      const updateRes = await request(app)
        .patch(`/api/v1/webhooks/${webhookId}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          events: ['order.created', 'order.paid', 'return.created'],
          isActive: false,
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.isActive).toBe(false);
      expect(updateRes.body.data.events).toContain('return.created');

      // 5. Delete Webhook Subscription
      const deleteRes = await request(app)
        .delete(`/api/v1/webhooks/${webhookId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(deleteRes.status).toBe(204);

      // Ensure it is gone
      const checkRes = await request(app)
        .get(`/api/v1/webhooks/${webhookId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(checkRes.status).toBe(404);
    });

    it('rejects subscription access to another non-admin user', async () => {
      const sub = await WebhookSubscription.create({
        user: adminUser._id,
        url: 'https://example.com/admin/hook',
        secret: webhookService.generateSecret(),
        events: ['*'],
      });

      const res = await request(app)
        .get(`/api/v1/webhooks/${sub._id}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(403);
    });
  });

  // ── 8.3 Admin Audit Log Query API ───────────────────────────────────────────

  describe('8.3 Admin Activity Audit Log', () => {
    it('persists audit log on sensitive action and enables admin querying and filtering', async () => {
      // Create manual audit log entries to test filtering
      await AuditLog.create([
        {
          action: 'USER_LOGIN',
          actor: customerUser._id,
          actorEmail: customerUser.email,
          actorRole: 'user',
          method: 'POST',
          path: '/api/v1/auth/login',
          statusCode: 200,
          success: true,
          ip: '127.0.0.1',
          userAgent: 'JestTestRunner',
        },
        {
          action: 'ADMIN_DELETE_USER',
          actor: adminUser._id,
          actorEmail: adminUser.email,
          actorRole: 'admin',
          resource: 'users',
          resourceId: customerUser._id.toString(),
          method: 'DELETE',
          path: `/api/v1/users/${customerUser._id}`,
          statusCode: 200,
          success: true,
          ip: '127.0.0.1',
          userAgent: 'JestTestRunner',
        },
      ]);

      // 1. Regular customer cannot access audit logs
      const forbidRes = await request(app)
        .get('/api/v1/audit-logs')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(forbidRes.status).toBe(403);

      // 2. Admin can query audit logs
      const adminListRes = await request(app)
        .get('/api/v1/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(adminListRes.status).toBe(200);
      expect(adminListRes.body.success).toBe(true);
      expect(adminListRes.body.pagination.total).toBeGreaterThanOrEqual(2);

      // 3. Admin can filter by action
      const filterRes = await request(app)
        .get('/api/v1/audit-logs?action=ADMIN_DELETE_USER')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(filterRes.status).toBe(200);
      expect(filterRes.body.data.length).toBe(1);
      expect(filterRes.body.data[0].action).toBe('ADMIN_DELETE_USER');
      expect(filterRes.body.data[0].actorRole).toBe('admin');

      // 4. Admin can get specific audit log by ID
      const singleRes = await request(app)
        .get(`/api/v1/audit-logs/${filterRes.body.data[0]._id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(singleRes.status).toBe(200);
      expect(singleRes.body.data.action).toBe('ADMIN_DELETE_USER');
    });
  });
});
