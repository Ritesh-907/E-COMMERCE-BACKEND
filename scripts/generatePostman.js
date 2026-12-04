#!/usr/bin/env node
'use strict';

/**
 * scripts/generatePostman.js — Complete Postman Collection & Environment Generator
 * ================================================================================
 * Generates:
 *   - postman/ecommerce-backend.postman_collection.json
 *   - postman/ecommerce-backend.postman_environment.json
 *
 * Ordered chronologically (00 → 22) matching `plan.md` so requests can be run
 * step-by-step from start to finish with automatic token & ID capture scripts.
 */

const fs   = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// ── Builder Helpers ───────────────────────────────────────────────────────────

function bearer(tokenVar) {
  return {
    type: 'bearer',
    bearer: [{ key: 'token', value: `{{${tokenVar}}}`, type: 'string' }],
  };
}

const NO_AUTH = { type: 'noauth' };

function makeUrl(rawUrl, hostVar = '{{baseUrl}}') {
  const fullUrlMatch = rawUrl.match(/^(https?):\/\/([^/?]+)(.*)$/);
  if (fullUrlMatch) {
    const [, protocol, hostname, rest] = fullUrlMatch;
    const [pathPart, queryPart] = rest.split('?');
    const urlObj = {
      raw:      rawUrl,
      protocol,
      host:     hostname.split('.'),
      path:     pathPart.split('/').filter(Boolean),
    };
    if (queryPart) {
      urlObj.query = queryPart.split('&').map((pair) => {
        const [key, ...val] = pair.split('=');
        return { key, value: val.join('=') };
      });
    }
    return urlObj;
  }

  const withoutHost = rawUrl.startsWith(hostVar)
    ? rawUrl.slice(hostVar.length)
    : rawUrl;
  const [pathPart, queryPart] = withoutHost.split('?');
  const segments = pathPart.split('/').filter(Boolean);

  const urlObj = {
    raw:  rawUrl,
    host: [hostVar],
    path: segments,
  };

  if (queryPart) {
    urlObj.query = queryPart.split('&').map((pair) => {
      const [key, ...rest] = pair.split('=');
      return { key, value: rest.join('=') };
    });
  }

  return urlObj;
}

function testEvent(lines) {
  if (!lines || lines.length === 0) return [];
  return [
    {
      listen: 'test',
      script: {
        type: 'text/javascript',
        exec: [
          'let res = {};',
          'try { res = pm.response.json(); } catch (e) {}',
          ...lines,
        ],
      },
    },
  ];
}

function reqItem({
  name,
  method = 'GET',
  url,
  hostVar = '{{baseUrl}}',
  authToken = 'userToken',
  headers = [],
  body = null,
  rawBody = null,
  test = [],
  description = '',
}) {
  const finalHeaders = [...headers];
  let requestBody;

  if (body !== null) {
    if (!finalHeaders.some((h) => h.key.toLowerCase() === 'content-type')) {
      finalHeaders.push({ key: 'Content-Type', value: 'application/json' });
    }
    requestBody = {
      mode: 'raw',
      raw:  JSON.stringify(body, null, 2),
    };
  } else if (rawBody !== null) {
    requestBody = rawBody;
  }

  const request = {
    auth:   authToken === null ? NO_AUTH : bearer(authToken),
    method,
    header: finalHeaders,
    url:    makeUrl(url, hostVar),
    ...(requestBody && { body: requestBody }),
    ...(description && { description }),
  };

  const events = testEvent(test);
  return {
    name,
    ...(events.length > 0 && { event: events }),
    request,
  };
}

function folder(name, items, description = '') {
  return {
    name,
    ...(description && { description }),
    item: items,
  };
}

// ── Collection Definition ─────────────────────────────────────────────────────

const DEFAULT_VARS = [
  ['rootUrl', 'http://localhost:5000'],
  ['baseUrl', 'http://localhost:5000/api/v1'],
  ['adminToken', ''],
  ['sellerToken', ''],
  ['userToken', ''],
  ['mfaToken', ''],
  ['apiKey', ''],
  ['apiKeyId', ''],
  ['userId', ''],
  ['sellerId', ''],
  ['sessionId', ''],
  ['addressId', ''],
  ['taxRuleId', ''],
  ['categoryId', ''],
  ['productId', ''],
  ['product2Id', ''],
  ['variantId', ''],
  ['questionId', ''],
  ['alertId', ''],
  ['couponId', ''],
  ['flashSaleId', ''],
  ['bundleId', ''],
  ['giftCardId', ''],
  ['giftCardCode', ''],
  ['cartItemId', ''],
  ['tempReservationId', ''],
  ['reservationId', ''],
  ['orderId', ''],
  ['codOrderId', ''],
  ['cardOrderId', ''],
  ['paymentIntentId', ''],
  ['clientSecret', ''],
  ['subOrderId', ''],
  ['payoutId', ''],
  ['reviewId', ''],
  ['returnId', ''],
  ['subscriptionId', ''],
  ['notificationId', ''],
  ['ticketId', ''],
  ['webhookId', ''],
  ['auditLogId', ''],
  ['stripeSecretKey', 'sk_test_51MockStripeSecretKeyForTestingOnly'],
  ['stripeSignature', ''],
  ['resetToken', ''],
  ['emailVerifyToken', ''],
];

const collection = {
  info: {
    name:        'E-Commerce Backend API (Complete)',
    _postman_id: 'ecom-api-collection-v2',
    description:
      'Complete chronological Postman collection for all endpoints (Steps 00–22 in plan.md). Uses 3 simple role tokens (adminToken, sellerToken, userToken) stored in the E-Commerce Local Environment.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: bearer('userToken'),
  variable: [
    { key: 'rootUrl', value: 'http://localhost:5000', type: 'string' },
    { key: 'baseUrl', value: 'http://localhost:5000/api/v1', type: 'string' },
  ],
  item: [
    // ── 02. System, Health, Docs & Observability ──────────────────────────────
    folder('02. System, Health & Observability', [
      reqItem({ name: 'Root Sanity Banner', hostVar: '{{rootUrl}}', url: '{{rootUrl}}/', authToken: null }),
      reqItem({ name: 'Root Liveness Probe (/health)', hostVar: '{{rootUrl}}', url: '{{rootUrl}}/health', authToken: null }),
      reqItem({ name: 'Root K8s Liveness (/health/live)', hostVar: '{{rootUrl}}', url: '{{rootUrl}}/health/live', authToken: null }),
      reqItem({ name: 'Root K8s Readiness (/health/ready)', hostVar: '{{rootUrl}}', url: '{{rootUrl}}/health/ready', authToken: null }),
      reqItem({ name: 'Prometheus Metrics (/metrics)', hostVar: '{{rootUrl}}', url: '{{rootUrl}}/metrics', authToken: null }),
      reqItem({ name: 'Versioned Liveness (/api/v1/health)', url: '{{baseUrl}}/health', authToken: null }),
      reqItem({ name: 'Versioned K8s Liveness (/api/v1/health/live)', url: '{{baseUrl}}/health/live', authToken: null }),
      reqItem({ name: 'Versioned K8s Readiness (/api/v1/health/ready)', url: '{{baseUrl}}/health/ready', authToken: null }),
      reqItem({ name: 'Deprecated Readiness (/api/v1/health/deep)', url: '{{baseUrl}}/health/deep', authToken: null }),
      reqItem({ name: 'Versioned Prometheus Metrics (/api/v1/health/metrics)', url: '{{baseUrl}}/health/metrics', authToken: null }),
      reqItem({ name: 'Swagger UI (Dev)', url: '{{baseUrl}}/docs', authToken: null }),
      reqItem({ name: 'OpenAPI Spec (JSON)', url: '{{baseUrl}}/docs.json', authToken: null }),
      reqItem({ name: 'OpenAPI Spec (YAML)', url: '{{baseUrl}}/docs.yaml', authToken: null }),
    ]),

    // ── 03. Authentication & Sessions ─────────────────────────────────────────
    folder('03. Auth & Sessions', [
      reqItem({
        name: 'Register New Customer',
        method: 'POST',
        url: '{{baseUrl}}/auth/register',
        authToken: null,
        body: {
          name:            'Postman Tester',
          email:           'postman.tester@example.com',
          password:        'TesterPassword123!',
          confirmPassword: 'TesterPassword123!',
        },
      }),
      reqItem({
        name: 'Login as Seeded Admin (admin@test.com)',
        method: 'POST',
        url: '{{baseUrl}}/auth/login',
        authToken: null,
        body: { email: 'admin@test.com', password: 'Admin123!' },
        test: [
          'if (res.accessToken) pm.environment.set("adminToken", res.accessToken);',
          'if (res.mfaToken) pm.environment.set("mfaToken", res.mfaToken);',
        ],
      }),
      reqItem({
        name: 'Login as Seeded Seller (seller@test.com)',
        method: 'POST',
        url: '{{baseUrl}}/auth/login',
        authToken: null,
        body: { email: 'seller@test.com', password: 'Seller123!' },
        test: [
          'if (res.accessToken) pm.environment.set("sellerToken", res.accessToken);',
          'if (res.mfaToken) pm.environment.set("mfaToken", res.mfaToken);',
        ],
      }),
      reqItem({
        name: 'Login as Seeded Customer (user@test.com)',
        method: 'POST',
        url: '{{baseUrl}}/auth/login',
        authToken: null,
        body: { email: 'user@test.com', password: 'User1234!' },
        test: [
          'if (res.accessToken) pm.environment.set("userToken", res.accessToken);',
          'if (res.data && res.data.user) pm.environment.set("userId", res.data.user._id);',
          'if (res.data && res.data.session) pm.environment.set("sessionId", res.data.session.id || res.data.session._id);',
          'if (res.mfaToken) pm.environment.set("mfaToken", res.mfaToken);',
        ],
      }),
      reqItem({
        name: 'Login Custom / Registered Customer',
        method: 'POST',
        url: '{{baseUrl}}/auth/login',
        authToken: null,
        body: { email: 'postman.tester@example.com', password: 'TesterPassword123!' },
        test: [
          'if (res.accessToken) pm.environment.set("userToken", res.accessToken);',
          'if (res.data && res.data.user) pm.environment.set("userId", res.data.user._id);',
          'if (res.mfaToken) pm.environment.set("mfaToken", res.mfaToken);',
        ],
      }),
      reqItem({
        name: 'Refresh Access Token (Cookie)',
        method: 'POST',
        url: '{{baseUrl}}/auth/refresh-token',
        authToken: null,
        test: [
          'const token = res.accessToken || (res.data && res.data.accessToken);',
          'if (token) pm.environment.set("userToken", token);',
        ],
      }),
      reqItem({
        name: 'Forgot Password',
        method: 'POST',
        url: '{{baseUrl}}/auth/forgot-password',
        authToken: null,
        body: { email: 'postman.tester@example.com' },
      }),
      reqItem({
        name: 'Reset Password',
        method: 'PATCH',
        url: '{{baseUrl}}/auth/reset-password/{{resetToken}}',
        authToken: null,
        body: {
          password:        'TesterPassword123!',
          confirmPassword: 'TesterPassword123!',
        },
        test: [
          'if (res.accessToken) pm.environment.set("userToken", res.accessToken);',
        ],
      }),
      reqItem({
        name: 'Verify Email',
        method: 'GET',
        url: '{{baseUrl}}/auth/verify-email/{{emailVerifyToken}}',
        authToken: null,
      }),
      reqItem({
        name: 'Resend Verification Email',
        method: 'POST',
        url: '{{baseUrl}}/auth/resend-verification',
        authToken: null,
        body: { email: 'postman.tester@example.com' },
      }),
      reqItem({
        name: 'Get Active Sessions',
        url: '{{baseUrl}}/auth/sessions',
        authToken: 'userToken',
        test: [
          'const list = (res.data && res.data.sessions) || res.data || [];',
          'if (Array.isArray(list) && list.length > 0) pm.environment.set("sessionId", list[list.length - 1]._id);',
        ],
      }),
      reqItem({
        name: 'Revoke Specific Session',
        method: 'DELETE',
        url: '{{baseUrl}}/auth/sessions/{{sessionId}}',
        authToken: 'userToken',
      }),
      reqItem({
        name: 'Google OAuth Start (Browser Only)',
        url: '{{baseUrl}}/auth/google',
        authToken: null,
      }),
      reqItem({
        name: 'Google OAuth Callback (Browser Only)',
        url: '{{baseUrl}}/auth/google/callback',
        authToken: null,
      }),
    ]),

    // ── 04. MFA (Two-Factor Auth) ─────────────────────────────────────────────
    folder('04. MFA (Two-Factor Auth)', [
      reqItem({ name: 'Get MFA Status', url: '{{baseUrl}}/mfa/status', authToken: 'userToken' }),
      reqItem({ name: 'Step 1: Start MFA Setup (Get QR)', method: 'POST', url: '{{baseUrl}}/mfa/setup', authToken: 'userToken' }),
      reqItem({
        name: 'Step 2: Confirm First TOTP (Enable)',
        method: 'POST',
        url: '{{baseUrl}}/mfa/verify-setup',
        authToken: 'userToken',
        body: { totpCode: '123456' },
      }),
      reqItem({
        name: 'Step 3: Login Verify (TOTP or Backup)',
        method: 'POST',
        url: '{{baseUrl}}/mfa/verify',
        authToken: null,
        body: { mfaToken: '{{mfaToken}}', totpCode: '123456' },
        test: [
          'if (res.data && res.data.accessToken) pm.environment.set("userToken", res.data.accessToken);',
        ],
      }),
      reqItem({
        name: 'Regenerate Backup Codes',
        method: 'POST',
        url: '{{baseUrl}}/mfa/backup-codes',
        authToken: 'userToken',
        body: { totpCode: '123456' },
      }),
      reqItem({
        name: 'Disable MFA',
        method: 'DELETE',
        url: '{{baseUrl}}/mfa/disable',
        authToken: 'userToken',
        body: { password: 'User1234!', totpCode: '123456' },
      }),
    ]),

    // ── 05. Admin Config: Feature Flags, Currencies & Tax Rules ───────────────
    folder('05. Admin Config (Flags, Currencies, Tax)', [
      reqItem({ name: 'List Feature Flags', url: '{{baseUrl}}/feature-flags', authToken: 'adminToken' }),
      reqItem({
        name: 'Upsert Feature Flag (subscriptions)',
        method: 'PUT',
        url: '{{baseUrl}}/feature-flags/subscriptions',
        authToken: 'adminToken',
        body: {
          name:              'Auto-Reorder Subscriptions',
          description:       'Enable recurring checkout subscriptions',
          enabled:           true,
          rolloutPercentage: 100,
          allowedRoles:      [],
        },
      }),
      reqItem({ name: 'Get Single Feature Flag', url: '{{baseUrl}}/feature-flags/subscriptions', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Sync Live Currency Rates (Free API)',
        method: 'POST',
        url: '{{baseUrl}}/currencies/admin/sync',
        authToken: 'adminToken',
        body: { overwriteManual: false },
      }),
      reqItem({
        name: 'Admin: Upsert Currency (EUR)',
        method: 'PUT',
        url: '{{baseUrl}}/currencies/admin/EUR',
        authToken: 'adminToken',
        body: { name: 'Euro', symbol: '€', rate: 0.92, isActive: true },
      }),
      reqItem({ name: 'List Active Currencies', url: '{{baseUrl}}/currencies', authToken: null }),
      reqItem({ name: 'Convert Currency (USD -> EUR)', url: '{{baseUrl}}/currencies/convert?amount=100&from=USD&to=EUR', authToken: null }),
      reqItem({
        name: 'Admin: Create Regional Tax Rule (US-CA)',
        method: 'POST',
        url: '{{baseUrl}}/tax-rules',
        authToken: 'adminToken',
        body: {
          country:  'US',
          state:    'CA',
          name:     'California Sales Tax',
          rate:     0.0825,
          isActive: true,
        },
        test: ['if (res.data && res.data.taxRule) pm.environment.set("taxRuleId", res.data.taxRule._id);'],
      }),
      reqItem({ name: 'Admin: List Tax Rules', url: '{{baseUrl}}/tax-rules', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Update Tax Rule',
        method: 'PATCH',
        url: '{{baseUrl}}/tax-rules/{{taxRuleId}}',
        authToken: 'adminToken',
        body: { rate: 0.085 },
      }),
      reqItem({
        name: 'Preview Regional Tax (Public)',
        method: 'POST',
        url: '{{baseUrl}}/tax-rules/preview',
        authToken: null,
        body: {
          itemsPrice:      200,
          shippingAddress: { country: 'US', state: 'CA' },
        },
      }),
    ]),

    // ── 06. Users, Addresses, API Keys & Admin Users ──────────────────────────
    folder('06. Users, Addresses & API Keys', [
      reqItem({
        name: 'Get My Profile',
        url: '{{baseUrl}}/users/me',
        authToken: 'userToken',
        test: ['if (res.data && res.data.user) pm.environment.set("userId", res.data.user._id);'],
      }),
      reqItem({
        name: 'Update My Profile',
        method: 'PATCH',
        url: '{{baseUrl}}/users/me',
        authToken: 'userToken',
        body: { name: 'Test Customer', phone: '+1-555-0199' },
      }),
      reqItem({
        name: 'Add Delivery Address',
        method: 'POST',
        url: '{{baseUrl}}/users/me/addresses',
        authToken: 'userToken',
        body: {
          street:    '742 Evergreen Terrace',
          city:      'Los Angeles',
          state:     'CA',
          zip:       '90001',
          country:   'US',
          phone:     '+1-555-0199',
          label:     'Home',
          isDefault: true,
        },
        test: [
          'const addrs = (res.data && res.data.addresses) || [];',
          'if (addrs.length > 0) pm.environment.set("addressId", addrs[addrs.length - 1]._id);',
        ],
      }),
      reqItem({
        name: 'Update Address',
        method: 'PATCH',
        url: '{{baseUrl}}/users/me/addresses/{{addressId}}',
        authToken: 'userToken',
        body: { label: 'Office', isDefault: true },
      }),
      reqItem({
        name: 'Set Default Address',
        method: 'PATCH',
        url: '{{baseUrl}}/users/me/addresses/{{addressId}}/default',
        authToken: 'userToken',
      }),
      reqItem({
        name: 'Delete Address',
        method: 'DELETE',
        url: '{{baseUrl}}/users/me/addresses/{{addressId}}',
        authToken: 'userToken',
      }),
      reqItem({
        name: 'Change My Password',
        method: 'PATCH',
        url: '{{baseUrl}}/users/me/password',
        authToken: 'userToken',
        body: {
          currentPassword: 'User1234!',
          newPassword:     'User1234!',
          confirmPassword: 'User1234!',
        },
      }),
      reqItem({
        name: 'Create Developer API Key',
        method: 'POST',
        url: '{{baseUrl}}/api-keys',
        authToken: 'userToken',
        body: {
          name:          'Postman Integration Key',
          permissions:   ['read:products', 'read:orders'],
          expiresInDays: 30,
          env:           'test',
        },
        test: [
          'if (res.data && res.data.rawKey) pm.environment.set("apiKey", res.data.rawKey);',
          'if (res.data && res.data.apiKey) pm.environment.set("apiKeyId", res.data.apiKey.id);',
        ],
      }),
      reqItem({
        name: 'Test X-API-Key Authentication',
        url: '{{baseUrl}}/orders/my-orders',
        authToken: null,
        headers: [{ key: 'X-API-Key', value: '{{apiKey}}' }],
      }),
      reqItem({ name: 'List My API Keys', url: '{{baseUrl}}/api-keys', authToken: 'userToken' }),
      reqItem({
        name: 'Rotate API Key',
        method: 'POST',
        url: '{{baseUrl}}/api-keys/{{apiKeyId}}/rotate',
        authToken: 'userToken',
        test: ['if (res.data && res.data.rawKey) pm.environment.set("apiKey", res.data.rawKey);'],
      }),
      reqItem({ name: 'Revoke API Key', method: 'DELETE', url: '{{baseUrl}}/api-keys/{{apiKeyId}}', authToken: 'userToken' }),
      reqItem({ name: 'Admin: Get All Users', url: '{{baseUrl}}/users?page=1&limit=10', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Get User by ID', url: '{{baseUrl}}/users/{{userId}}', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Update User Role / Active',
        method: 'PATCH',
        url: '{{baseUrl}}/users/{{userId}}',
        authToken: 'adminToken',
        body: { isActive: true },
      }),
    ]),

    // ── 07. Marketplace Seller Onboarding & Verification ──────────────────────
    folder('07. Marketplace Onboarding & Storefronts', [
      reqItem({
        name: 'Apply as Seller',
        method: 'POST',
        url: '{{baseUrl}}/sellers/apply',
        authToken: 'userToken',
        body: {
          storeName:    'Acme Gadgets Store',
          description:  'Quality smart home electronics and accessories.',
          supportEmail: 'support@acmegadgets.test',
          supportPhone: '+1-555-0144',
          businessAddress: {
            street:  '100 Market St',
            city:    'San Francisco',
            state:   'CA',
            zip:     '94105',
            country: 'US',
          },
        },
        test: ['if (res.data && res.data.profile) pm.environment.set("sellerId", res.data.profile._id);'],
      }),
      reqItem({
        name: 'Admin: List Sellers',
        url: '{{baseUrl}}/sellers/admin/all?page=1&limit=20',
        authToken: 'adminToken',
        test: [
          'const list = res.data || [];',
          'if (!pm.environment.get("sellerId") && Array.isArray(list) && list.length > 0) pm.environment.set("sellerId", list[0]._id);',
        ],
      }),
      reqItem({
        name: 'Admin: Approve Seller Application',
        method: 'PATCH',
        url: '{{baseUrl}}/sellers/admin/{{sellerId}}/verify',
        authToken: 'adminToken',
        body: { status: 'approved', commissionRate: 0.1 },
      }),
      reqItem({ name: 'Seller: Get My Profile', url: '{{baseUrl}}/sellers/me/profile', authToken: 'sellerToken' }),
      reqItem({
        name: 'Seller: Update My Profile',
        method: 'PATCH',
        url: '{{baseUrl}}/sellers/me/profile',
        authToken: 'sellerToken',
        body: { description: 'Official storefront description updated via Postman.' },
      }),
      reqItem({ name: 'List Public Storefronts', url: '{{baseUrl}}/sellers', authToken: null }),
      reqItem({ name: 'Get Storefront by ID or Slug', url: '{{baseUrl}}/sellers/{{sellerId}}', authToken: null }),
    ]),

    // ── 08. Categories, Products & Bulk Import/Export ─────────────────────────
    folder('08. Categories, Products & Bulk Ops', [
      reqItem({
        name: 'Admin: Create Category',
        method: 'POST',
        url: '{{baseUrl}}/categories',
        authToken: 'adminToken',
        body: { name: 'Smart Home Devices', order: 10, isActive: true },
        test: ['if (res.data && res.data.category) pm.environment.set("categoryId", res.data.category._id);'],
      }),
      reqItem({ name: 'Get All Categories (Flat)', url: '{{baseUrl}}/categories', authToken: null }),
      reqItem({ name: 'Get Categories Tree', url: '{{baseUrl}}/categories?format=tree', authToken: null }),
      reqItem({ name: 'Get Category by ID / Slug', url: '{{baseUrl}}/categories/{{categoryId}}', authToken: null }),
      reqItem({
        name: 'Admin: Update Category',
        method: 'PATCH',
        url: '{{baseUrl}}/categories/{{categoryId}}',
        authToken: 'adminToken',
        body: { order: 11 },
      }),
      reqItem({
        name: 'Create Primary Product (Seller)',
        method: 'POST',
        url: '{{baseUrl}}/products',
        authToken: 'sellerToken',
        body: {
          name:         'Smart Wi-Fi Thermostat Pro',
          description:  'Energy-saving programmable smart thermostat with room sensors, voice assistant support, and mobile app control.',
          shortDesc:    'Wi-Fi programmable smart thermostat',
          price:        149.99,
          comparePrice: 189.99,
          category:     '{{categoryId}}',
          stock:        60,
          sku:          'THERM-PRO-001',
          brand:        'EcoTech',
          tags:         ['smart-home', 'wifi', 'energy-saver'],
          isFeatured:   true,
          isPublished:  true,
          attributes:   { color: 'Matte Black', warrantyYears: 2 },
          variants: [
            { sku: 'THERM-PRO-BLK', attributes: { color: 'Black' }, price: 149.99, stock: 35, isDefault: true },
            { sku: 'THERM-PRO-WHT', attributes: { color: 'White' }, price: 159.99, stock: 25, isDefault: false },
          ],
          bulkPricing: [
            { minQuantity: 5, unitPrice: 135.0 },
            { minQuantity: 10, unitPrice: 120.0 },
          ],
          translations: {
            es: {
              name:      'Termostato Inteligente Wi-Fi Pro',
              shortDesc: 'Termostato programable inteligente',
            },
          },
        },
        test: [
          'if (res.data && res.data.product) {',
          '  pm.environment.set("productId", res.data.product._id);',
          '  if (res.data.product.variants && res.data.product.variants.length > 0) {',
          '    pm.environment.set("variantId", res.data.product.variants[0]._id);',
          '  }',
          '}',
        ],
      }),
      reqItem({
        name: 'Create Second Product (for Bundles)',
        method: 'POST',
        url: '{{baseUrl}}/products',
        authToken: 'sellerToken',
        body: {
          name:        'Smart Motion Sensor Zigbee',
          description: 'Compact Zigbee motion and temperature sensor for automated smart home triggers and instant alerts.',
          shortDesc:   'Compact Zigbee motion sensor',
          price:       29.99,
          category:    '{{categoryId}}',
          stock:       100,
          sku:         'SENSOR-ZIG-001',
          brand:       'EcoTech',
          isPublished: true,
        },
        test: ['if (res.data && res.data.product) pm.environment.set("product2Id", res.data.product._id);'],
      }),
      reqItem({
        name: 'Update Product (Seller/Admin)',
        method: 'PATCH',
        url: '{{baseUrl}}/products/{{productId}}',
        authToken: 'sellerToken',
        body: { stock: 65, isPublished: true },
      }),
      reqItem({
        name: 'Bulk Import Products (JSON Array)',
        method: 'POST',
        url: '{{baseUrl}}/bulk/products/import',
        authToken: 'sellerToken',
        body: {
          products: [
            {
              name:        'Smart Door Contact Sensor',
              description: 'Magnetic smart door and window contact sensor with instant push alerts and battery status monitoring.',
              price:       24.99,
              category:    '{{categoryId}}',
              stock:       80,
              sku:         'DOOR-SENS-001',
              isPublished: true,
            },
          ],
        },
      }),
      reqItem({ name: 'Bulk Export Products (CSV)', url: '{{baseUrl}}/bulk/products/export?format=csv', authToken: 'sellerToken' }),
      reqItem({ name: 'Bulk Export Orders (JSON)', url: '{{baseUrl}}/bulk/orders/export?format=json', authToken: 'sellerToken' }),
    ]),

    // ── 09. Catalog Discovery, Search & Localization ──────────────────────────
    folder('09. Product Discovery & Localization', [
      reqItem({ name: 'List All Products', url: '{{baseUrl}}/products?page=1&limit=10&sort=-createdAt', authToken: null }),
      reqItem({ name: 'Get Featured Products', url: '{{baseUrl}}/products/featured', authToken: null }),
      reqItem({ name: 'Faceted Search', url: '{{baseUrl}}/products/search/facets?search=thermostat&minPrice=50&maxPrice=300', authToken: null }),
      reqItem({ name: 'Search Autocomplete', url: '{{baseUrl}}/products/search/autocomplete?q=smart', authToken: null }),
      reqItem({ name: 'Get Product Detail (Logs View History)', url: '{{baseUrl}}/products/{{productId}}', authToken: 'userToken' }),
      reqItem({
        name: 'Get Localized Product (Spanish + EUR)',
        url: '{{baseUrl}}/products/{{productId}}?lang=es&currency=EUR',
        authToken: null,
        headers: [
          { key: 'Accept-Language', value: 'es' },
          { key: 'X-Currency', value: 'EUR' },
        ],
      }),
      reqItem({ name: 'Get Related Products', url: '{{baseUrl}}/products/{{productId}}/related', authToken: null }),
      reqItem({ name: 'Frequently Bought Together', url: '{{baseUrl}}/products/{{productId}}/frequently-bought-together', authToken: null }),
      reqItem({ name: 'Recently Viewed Recommendations', url: '{{baseUrl}}/products/recommendations/recently-viewed', authToken: 'userToken' }),
    ]),

    // ── 10. Q&A, Alerts & Wishlist ────────────────────────────────────────────
    folder('10. Product Q&A, Alerts & Wishlist', [
      reqItem({
        name: 'Ask Product Question',
        method: 'POST',
        url: '{{baseUrl}}/products/{{productId}}/questions',
        authToken: 'userToken',
        body: { question: 'Does this thermostat require a C-wire for installation?' },
        test: ['if (res.data && res.data.question) pm.environment.set("questionId", res.data.question._id);'],
      }),
      reqItem({ name: 'List Product Questions', url: '{{baseUrl}}/products/{{productId}}/questions', authToken: null }),
      reqItem({
        name: 'Answer Product Question (Seller/Admin)',
        method: 'POST',
        url: '{{baseUrl}}/products/{{productId}}/questions/{{questionId}}/answers',
        authToken: 'sellerToken',
        body: { answer: 'A C-wire is recommended, and a power adapter kit is included in the box.' },
      }),
      reqItem({
        name: 'Toggle Helpful Vote on Question',
        method: 'POST',
        url: '{{baseUrl}}/products/{{productId}}/questions/{{questionId}}/helpful',
        authToken: 'userToken',
      }),
      reqItem({
        name: 'Delete Product Question',
        method: 'DELETE',
        url: '{{baseUrl}}/products/{{productId}}/questions/{{questionId}}',
        authToken: 'userToken',
      }),
      reqItem({
        name: 'Subscribe to Price-Drop Alert',
        method: 'POST',
        url: '{{baseUrl}}/alerts',
        authToken: 'userToken',
        body: {
          productId:   '{{productId}}',
          variantId:   '{{variantId}}',
          alertType:   'price_drop',
          targetPrice: 129.99,
        },
        test: ['if (res.data && res.data.alert) pm.environment.set("alertId", res.data.alert._id);'],
      }),
      reqItem({ name: 'List My Alerts', url: '{{baseUrl}}/alerts?isActive=true', authToken: 'userToken' }),
      reqItem({ name: 'Delete Alert', method: 'DELETE', url: '{{baseUrl}}/alerts/{{alertId}}', authToken: 'userToken' }),
      reqItem({
        name: 'Add Product to Wishlist',
        method: 'POST',
        url: '{{baseUrl}}/wishlist',
        authToken: 'userToken',
        body: { productId: '{{productId}}' },
      }),
      reqItem({ name: 'Get My Wishlist', url: '{{baseUrl}}/wishlist', authToken: 'userToken' }),
      reqItem({
        name: 'Move Wishlist Item to Cart',
        method: 'POST',
        url: '{{baseUrl}}/wishlist/{{productId}}/move-to-cart',
        authToken: 'userToken',
      }),
      reqItem({
        name: 'Re-add to Wishlist (for Delete Test)',
        method: 'POST',
        url: '{{baseUrl}}/wishlist',
        authToken: 'userToken',
        body: { productId: '{{productId}}' },
      }),
      reqItem({ name: 'Remove from Wishlist', method: 'DELETE', url: '{{baseUrl}}/wishlist/{{productId}}', authToken: 'userToken' }),
    ]),

    // ── 11. Coupons, Flash Sales & Bundles ────────────────────────────────────
    folder('11. Coupons, Flash Sales & Bundles', [
      reqItem({
        name: 'Admin: Create Coupon (SAVE20)',
        method: 'POST',
        url: '{{baseUrl}}/coupons',
        authToken: 'adminToken',
        body: {
          code:          'SAVE20',
          type:          'percentage',
          discount:      20,
          minOrderValue: 50,
          maxDiscount:   100,
          usageLimit:    500,
          userLimit:     5,
          expiryDate:    '2027-12-31T23:59:59.000Z',
          isActive:      true,
          description:   '20% off orders over $50',
        },
        test: ['if (res.data && res.data.coupon) pm.environment.set("couponId", res.data.coupon._id);'],
      }),
      reqItem({
        name: 'Validate Coupon (Customer)',
        method: 'POST',
        url: '{{baseUrl}}/coupons/validate',
        authToken: 'userToken',
        body: { code: 'SAVE20', orderTotal: 150 },
      }),
      reqItem({ name: 'Admin: Get All Coupons', url: '{{baseUrl}}/coupons?page=1&limit=20', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Get Coupon Stats', url: '{{baseUrl}}/coupons/stats', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Get Coupon by ID', url: '{{baseUrl}}/coupons/{{couponId}}', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Update Coupon',
        method: 'PATCH',
        url: '{{baseUrl}}/coupons/{{couponId}}',
        authToken: 'adminToken',
        body: { description: 'Updated 20% off seasonal promo' },
      }),
      reqItem({
        name: 'Admin: Create Flash Sale',
        method: 'POST',
        url: '{{baseUrl}}/flash-sales',
        authToken: 'adminToken',
        body: {
          title:       'Weekend Tech Flash Sale',
          description: 'Limited-time discount on smart home gear',
          startsAt:    '2026-01-01T00:00:00.000Z',
          endsAt:      '2027-12-31T23:59:59.000Z',
          isActive:    true,
          items: [
            {
              product:            '{{productId}}',
              salePrice:          119.99,
              maxQuantityPerUser: 5,
              totalQuota:         50,
            },
          ],
        },
        test: ['if (res.data && res.data.flashSale) pm.environment.set("flashSaleId", res.data.flashSale._id);'],
      }),
      reqItem({ name: 'Get Active Flash Sales (Public)', url: '{{baseUrl}}/flash-sales/active', authToken: null }),
      reqItem({ name: 'Admin: List All Flash Sales', url: '{{baseUrl}}/flash-sales', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Update Flash Sale',
        method: 'PATCH',
        url: '{{baseUrl}}/flash-sales/{{flashSaleId}}',
        authToken: 'adminToken',
        body: { title: 'Extended Tech Flash Sale' },
      }),
      reqItem({
        name: 'Create Product Bundle (Seller/Admin)',
        method: 'POST',
        url: '{{baseUrl}}/bundles',
        authToken: 'sellerToken',
        body: {
          name:        'Complete Smart Home Starter Bundle',
          description: 'Thermostat Pro + Motion Sensor value pack',
          items: [
            { product: '{{productId}}', quantity: 1 },
            { product: '{{product2Id}}', quantity: 1 },
          ],
          bundlePrice: 155.0,
          isPublished: true,
        },
        test: ['if (res.data && res.data.bundle) pm.environment.set("bundleId", res.data.bundle._id);'],
      }),
      reqItem({ name: 'List Bundles (Public)', url: '{{baseUrl}}/bundles', authToken: null }),
      reqItem({ name: 'Get Bundle by ID or Slug', url: '{{baseUrl}}/bundles/{{bundleId}}', authToken: null }),
      reqItem({
        name: 'Update Bundle (Seller/Admin)',
        method: 'PATCH',
        url: '{{baseUrl}}/bundles/{{bundleId}}',
        authToken: 'sellerToken',
        body: { bundlePrice: 150.0 },
      }),
      reqItem({
        name: 'Add Bundle to Cart',
        method: 'POST',
        url: '{{baseUrl}}/bundles/{{bundleId}}/add-to-cart',
        authToken: 'userToken',
      }),
    ]),

    // ── 12. Gift Cards, Wallet & Loyalty ──────────────────────────────────────
    folder('12. Gift Cards, Wallet & Loyalty', [
      reqItem({
        name: 'Admin: Create Gift Card',
        method: 'POST',
        url: '{{baseUrl}}/gift-cards/admin',
        authToken: 'adminToken',
        body: {
          amount:  50,
          code:    'GIFT50TEST',
          message: 'Welcome bonus gift card',
        },
        test: ['if (res.data && res.data.giftCard) pm.environment.set("giftCardId", res.data.giftCard._id);'],
      }),
      reqItem({ name: 'Check Gift Card Balance', url: '{{baseUrl}}/gift-cards/balance/GIFT50TEST', authToken: 'userToken' }),
      reqItem({
        name: 'Redeem Gift Card to Wallet',
        method: 'POST',
        url: '{{baseUrl}}/gift-cards/redeem-to-wallet',
        authToken: 'userToken',
        body: { code: 'GIFT50TEST' },
      }),
      reqItem({
        name: 'Admin: Credit Customer Wallet ($500)',
        method: 'POST',
        url: '{{baseUrl}}/wallet/admin/{{userId}}/adjust',
        authToken: 'adminToken',
        body: {
          type:        'credit',
          amount:      500,
          description: 'Postman E2E test wallet funding',
        },
      }),
      reqItem({
        name: 'Purchase Gift Card Using Wallet ($25)',
        method: 'POST',
        url: '{{baseUrl}}/gift-cards/purchase',
        authToken: 'userToken',
        body: {
          amount:         25,
          recipientEmail: 'friend@example.com',
          message:        'Happy Birthday!',
        },
        test: ['if (res.data && res.data.giftCard) pm.environment.set("giftCardCode", res.data.giftCard.code);'],
      }),
      reqItem({ name: 'Get My Gift Cards', url: '{{baseUrl}}/gift-cards/my', authToken: 'userToken' }),
      reqItem({ name: 'Admin: List Gift Cards', url: '{{baseUrl}}/gift-cards/admin', authToken: 'adminToken' }),
      reqItem({ name: 'Get My Wallet Balance', url: '{{baseUrl}}/wallet', authToken: 'userToken' }),
      reqItem({ name: 'Get My Wallet Transactions', url: '{{baseUrl}}/wallet/transactions?page=1&limit=20', authToken: 'userToken' }),
      reqItem({
        name: 'Initiate Wallet Stripe Top-Up',
        method: 'POST',
        url: '{{baseUrl}}/wallet/topup',
        authToken: 'userToken',
        headers: [{ key: 'Idempotency-Key', value: 'wallet-topup-{{$timestamp}}' }],
        body: { amount: 25.0 },
      }),
      reqItem({ name: 'Admin: Inspect User Wallet', url: '{{baseUrl}}/wallet/admin/{{userId}}', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Freeze User Wallet',
        method: 'PATCH',
        url: '{{baseUrl}}/wallet/admin/{{userId}}/freeze',
        authToken: 'adminToken',
        body: { isFrozen: true },
      }),
      reqItem({
        name: 'Admin: Unfreeze User Wallet',
        method: 'PATCH',
        url: '{{baseUrl}}/wallet/admin/{{userId}}/freeze',
        authToken: 'adminToken',
        body: { isFrozen: false },
      }),
      reqItem({
        name: 'Admin: Award Loyalty Points (500)',
        method: 'POST',
        url: '{{baseUrl}}/loyalty/admin/{{userId}}/award',
        authToken: 'adminToken',
        body: { points: 500, description: 'VIP welcome points' },
      }),
      reqItem({ name: 'Get My Loyalty Balance', url: '{{baseUrl}}/loyalty', authToken: 'userToken' }),
      reqItem({ name: 'Get My Loyalty Transactions', url: '{{baseUrl}}/loyalty/transactions', authToken: 'userToken' }),
      reqItem({
        name: 'Redeem Loyalty Points to Wallet (100)',
        method: 'POST',
        url: '{{baseUrl}}/loyalty/redeem',
        authToken: 'userToken',
        body: { points: 100 },
      }),
    ]),

    // ── 13. Shopping Cart Flow ────────────────────────────────────────────────
    folder('13. Shopping Cart', [
      reqItem({ name: 'Get Cart', url: '{{baseUrl}}/cart', authToken: 'userToken' }),
      reqItem({
        name: 'Add Item to Cart',
        method: 'POST',
        url: '{{baseUrl}}/cart/items',
        authToken: 'userToken',
        body: { productId: '{{productId}}', quantity: 2 },
        test: [
          'const items = (res.data && res.data.cart && res.data.cart.items) || [];',
          'if (items.length > 0) pm.environment.set("cartItemId", items[items.length - 1]._id);',
        ],
      }),
      reqItem({
        name: 'Update Cart Item Quantity',
        method: 'PATCH',
        url: '{{baseUrl}}/cart/items/{{cartItemId}}',
        authToken: 'userToken',
        body: { quantity: 3 },
      }),
      reqItem({
        name: 'Apply Coupon to Cart',
        method: 'POST',
        url: '{{baseUrl}}/cart/coupon',
        authToken: 'userToken',
        body: { code: 'SAVE20' },
      }),
      reqItem({ name: 'Remove Coupon from Cart', method: 'DELETE', url: '{{baseUrl}}/cart/coupon', authToken: 'userToken' }),
      reqItem({ name: 'Remove Item from Cart', method: 'DELETE', url: '{{baseUrl}}/cart/items/{{cartItemId}}', authToken: 'userToken' }),
      reqItem({ name: 'Clear Cart', method: 'DELETE', url: '{{baseUrl}}/cart', authToken: 'userToken' }),
    ]),

    // ── 14. Checkout, Quotes, Reservations & Orders ───────────────────────────
    folder('14. Checkout & Orders', [
      reqItem({
        name: 'Get Shipping & Tax Quote',
        method: 'POST',
        url: '{{baseUrl}}/orders/shipping-quote',
        authToken: 'userToken',
        body: {
          items: [{ product: '{{productId}}', variantId: '{{variantId}}', quantity: 2 }],
          shippingAddress: { country: 'US', state: 'CA', zip: '90001' },
          shippingMethod:  'express',
          couponCode:      'SAVE20',
        },
      }),
      reqItem({
        name: 'Reserve Stock (Disposable Reservation)',
        method: 'POST',
        url: '{{baseUrl}}/orders/reserve-stock',
        authToken: 'userToken',
        body: {
          items:      [{ product: '{{productId}}', variantId: '{{variantId}}', quantity: 1 }],
          ttlMinutes: 10,
        },
        test: ['if (res.data && res.data.reservation) pm.environment.set("tempReservationId", res.data.reservation._id);'],
      }),
      reqItem({
        name: 'Release Stock Reservation',
        method: 'DELETE',
        url: '{{baseUrl}}/orders/reserve-stock/{{tempReservationId}}',
        authToken: 'userToken',
      }),
      reqItem({
        name: 'Reserve Stock (For Checkout)',
        method: 'POST',
        url: '{{baseUrl}}/orders/reserve-stock',
        authToken: 'userToken',
        body: {
          items:      [{ product: '{{productId}}', variantId: '{{variantId}}', quantity: 2 }],
          ttlMinutes: 15,
        },
        test: ['if (res.data && res.data.reservation) pm.environment.set("reservationId", res.data.reservation._id);'],
      }),
      reqItem({
        name: 'Create Primary Order (Wallet + Coupon + GiftCard + Reservation)',
        method: 'POST',
        url: '{{baseUrl}}/orders',
        authToken: 'userToken',
        headers: [{ key: 'Idempotency-Key', value: 'order-primary-{{$guid}}' }],
        body: {
          items: [{ product: '{{productId}}', variantId: '{{variantId}}', quantity: 2 }],
          shippingAddress: {
            street:  '742 Evergreen Terrace',
            city:    'Los Angeles',
            state:   'CA',
            zip:     '90001',
            country: 'US',
            phone:   '+1-555-0199',
          },
          paymentMethod:  'wallet',
          shippingMethod: 'express',
          couponCode:     'SAVE20',
          giftCardCode:   '{{giftCardCode}}',
          reservationId:  '{{reservationId}}',
          notes:          'Leave at front porch',
        },
        test: [
          'if (res.data && res.data.order) pm.environment.set("orderId", res.data.order._id);',
          'if (res.data && res.data.subOrders && res.data.subOrders.length > 0) pm.environment.set("subOrderId", res.data.subOrders[0]._id);',
        ],
      }),
      reqItem({
        name: 'Create COD Order (For Cancellation Test)',
        method: 'POST',
        url: '{{baseUrl}}/orders',
        authToken: 'userToken',
        headers: [{ key: 'Idempotency-Key', value: 'order-cod-{{$guid}}' }],
        body: {
          items: [{ product: '{{productId}}', quantity: 1 }],
          shippingAddress: {
            street:  '742 Evergreen Terrace',
            city:    'Los Angeles',
            state:   'CA',
            zip:     '90001',
            country: 'US',
            phone:   '+1-555-0199',
          },
          paymentMethod:  'cod',
          shippingMethod: 'standard',
        },
        test: ['if (res.data && res.data.order) pm.environment.set("codOrderId", res.data.order._id);'],
      }),
      reqItem({
        name: 'Create Card Order (For Stripe PaymentIntent)',
        method: 'POST',
        url: '{{baseUrl}}/orders',
        authToken: 'userToken',
        headers: [{ key: 'Idempotency-Key', value: 'order-card-{{$guid}}' }],
        body: {
          items: [{ product: '{{product2Id}}', quantity: 1 }],
          shippingAddress: {
            street:  '742 Evergreen Terrace',
            city:    'Los Angeles',
            state:   'CA',
            zip:     '90001',
            country: 'US',
            phone:   '+1-555-0199',
          },
          paymentMethod:  'card',
          shippingMethod: 'standard',
        },
        test: ['if (res.data && res.data.order) pm.environment.set("cardOrderId", res.data.order._id);'],
      }),
      reqItem({ name: 'Get My Orders', url: '{{baseUrl}}/orders/my-orders?page=1&limit=10', authToken: 'userToken' }),
      reqItem({ name: 'Get Order by ID', url: '{{baseUrl}}/orders/{{orderId}}', authToken: 'userToken' }),
      reqItem({ name: 'Get Order Invoice (PDF)', url: '{{baseUrl}}/orders/{{orderId}}/invoice?format=pdf', authToken: 'userToken' }),
      reqItem({ name: 'Get Order Invoice (HTML / JSON)', url: '{{baseUrl}}/orders/{{orderId}}/invoice?format=json', authToken: 'userToken' }),
    ]),

    // ── 15. Stripe Payments & Webhooks ────────────────────────────────────────
    folder('15. Payments (Stripe)', [
      reqItem({
        name: 'Create Stripe PaymentIntent',
        method: 'POST',
        url: '{{baseUrl}}/payments/create-intent',
        authToken: 'userToken',
        headers: [{ key: 'Idempotency-Key', value: 'pay-intent-{{$guid}}' }],
        body: { orderId: '{{cardOrderId}}' },
        test: [
          'if (res.data && res.data.paymentIntentId) pm.environment.set("paymentIntentId", res.data.paymentIntentId);',
          'if (res.data && res.data.clientSecret) pm.environment.set("clientSecret", res.data.clientSecret);',
        ],
      }),
      reqItem({
        name: 'Confirm PaymentIntent via Stripe API (Optional)',
        method: 'POST',
        url: 'https://api.stripe.com/v1/payment_intents/{{paymentIntentId}}/confirm',
        hostVar: 'https://api.stripe.com',
        authToken: 'stripeSecretKey',
        headers: [{ key: 'Content-Type', value: 'application/x-www-form-urlencoded' }],
        rawBody: {
          mode: 'urlencoded',
          urlencoded: [
            { key: 'payment_method', value: 'pm_card_visa', type: 'text' },
            { key: 'return_url', value: 'http://localhost:3000/order/success', type: 'text' },
          ],
        },
      }),
      reqItem({
        name: 'Stripe Webhook (Use Stripe CLI for Valid Signature)',
        method: 'POST',
        url: '{{baseUrl}}/payments/webhook',
        authToken: null,
        headers: [{ key: 'stripe-signature', value: '{{stripeSignature}}' }],
        body: { type: 'payment_intent.succeeded' },
      }),
      reqItem({
        name: 'Admin: Manual Stripe Refund',
        method: 'POST',
        url: '{{baseUrl}}/payments/refund/{{cardOrderId}}',
        authToken: 'adminToken',
        body: { amount: 10.0, reason: 'Partial goodwill refund' },
      }),
    ]),

    // ── 16. Fulfillment & Marketplace Sub-Orders / Payouts ────────────────────
    folder('16. Fulfillment & Marketplace Sub-Orders', [
      reqItem({ name: 'Admin: Get All Orders', url: '{{baseUrl}}/orders/admin/all?page=1&limit=20', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Add Tracking Number (Auto-Ships)',
        method: 'PATCH',
        url: '{{baseUrl}}/orders/admin/{{orderId}}/tracking',
        authToken: 'adminToken',
        body: { trackingNumber: '1Z999AA10123456784', autoShip: true },
      }),
      reqItem({
        name: 'Admin: Append Tracking Event',
        method: 'POST',
        url: '{{baseUrl}}/orders/admin/{{orderId}}/tracking-events',
        authToken: 'adminToken',
        body: {
          status:      'Out for Delivery',
          location:    'Los Angeles Distribution Hub',
          description: 'Loaded onto local delivery vehicle',
        },
      }),
      reqItem({
        name: 'Admin: Mark Order Delivered',
        method: 'PATCH',
        url: '{{baseUrl}}/orders/admin/{{orderId}}/status',
        authToken: 'adminToken',
        body: { status: 'delivered' },
      }),
      reqItem({
        name: 'Seller: List My Sub-Orders',
        url: '{{baseUrl}}/sellers/me/orders',
        authToken: 'sellerToken',
        test: [
          'const list = res.data || [];',
          'if (Array.isArray(list) && list.length > 0) pm.environment.set("subOrderId", list[0]._id);',
        ],
      }),
      reqItem({ name: 'Seller: Get Single Sub-Order', url: '{{baseUrl}}/sellers/me/orders/{{subOrderId}}', authToken: 'sellerToken' }),
      reqItem({
        name: 'Seller: Update Sub-Order Status (Delivered)',
        method: 'PATCH',
        url: '{{baseUrl}}/sellers/me/orders/{{subOrderId}}/status',
        authToken: 'sellerToken',
        body: {
          status:         'delivered',
          trackingNumber: 'SELLER-TRK-99881',
          location:       'Warehouse A',
          description:    'Delivered by vendor courier',
        },
      }),
      reqItem({ name: 'Seller: Get My Analytics', url: '{{baseUrl}}/sellers/me/analytics', authToken: 'sellerToken' }),
      reqItem({
        name: 'Seller: Request Payout ($10 to Wallet)',
        method: 'POST',
        url: '{{baseUrl}}/sellers/me/payouts',
        authToken: 'sellerToken',
        body: {
          amount:      10.0,
          destination: 'wallet',
          notes:       'Weekly marketplace settlement',
        },
        test: ['if (res.data && res.data.payout) pm.environment.set("payoutId", res.data.payout._id);'],
      }),
      reqItem({ name: 'Seller: List My Payouts', url: '{{baseUrl}}/sellers/me/payouts', authToken: 'sellerToken' }),
      reqItem({ name: 'Admin: List All Payout Requests', url: '{{baseUrl}}/sellers/admin/payouts', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Approve Seller Payout',
        method: 'PATCH',
        url: '{{baseUrl}}/sellers/admin/payouts/{{payoutId}}',
        authToken: 'adminToken',
        body: { action: 'approve', adminNote: 'Verified and settled' },
      }),
    ]),

    // ── 17. Product Reviews ───────────────────────────────────────────────────
    folder('17. Reviews', [
      reqItem({
        name: 'Create Review (After Delivery)',
        method: 'POST',
        url: '{{baseUrl}}/products/{{productId}}/reviews',
        authToken: 'userToken',
        body: {
          rating:  5,
          title:   'Works seamlessly and saves energy',
          comment: 'Setup took less than 15 minutes and the mobile app works reliably every day.',
        },
        test: ['if (res.data && res.data.review) pm.environment.set("reviewId", res.data.review._id);'],
      }),
      reqItem({ name: 'Get Product Reviews', url: '{{baseUrl}}/products/{{productId}}/reviews?page=1&limit=10&sort=newest', authToken: null }),
      reqItem({ name: 'Get All Reviews', url: '{{baseUrl}}/reviews?page=1&limit=10', authToken: null }),
      reqItem({
        name: 'Update My Review',
        method: 'PATCH',
        url: '{{baseUrl}}/reviews/{{reviewId}}',
        authToken: 'userToken',
        body: { rating: 4, comment: 'Great overall, minor app notification delay occasionally.' },
      }),
      reqItem({ name: 'Toggle Like on Review', method: 'POST', url: '{{baseUrl}}/reviews/{{reviewId}}/like', authToken: 'userToken' }),
      reqItem({ name: 'Delete Review', method: 'DELETE', url: '{{baseUrl}}/reviews/{{reviewId}}', authToken: 'userToken' }),
    ]),

    // ── 18. Order Cancellation & Returns (RMA) ────────────────────────────────
    folder('18. Order Cancellation & Returns (RMA)', [
      reqItem({
        name: 'Cancel Pending COD Order',
        method: 'PATCH',
        url: '{{baseUrl}}/orders/{{codOrderId}}/cancel',
        authToken: 'userToken',
        body: { reason: 'Ordered wrong variant by mistake' },
      }),
      reqItem({
        name: 'Request Return on Delivered Order',
        method: 'POST',
        url: '{{baseUrl}}/orders/{{orderId}}/returns',
        authToken: 'userToken',
        body: {
          items: [{ productId: '{{productId}}', quantity: 1, reason: 'changed_mind' }],
          customerNote: 'Returning one extra unit unopened',
        },
        test: ['if (res.data && res.data.return) pm.environment.set("returnId", res.data.return._id);'],
      }),
      reqItem({ name: 'List Returns', url: '{{baseUrl}}/returns', authToken: 'userToken' }),
      reqItem({ name: 'Get Return Details by ID', url: '{{baseUrl}}/returns/{{returnId}}', authToken: 'userToken' }),
      reqItem({
        name: 'Admin: Update RMA Status (items_received)',
        method: 'PATCH',
        url: '{{baseUrl}}/returns/{{returnId}}/status',
        authToken: 'adminToken',
        body: { status: 'items_received', adminNote: 'Unit inspected in good condition' },
      }),
      reqItem({
        name: 'Admin: Process Refund to Wallet & Restore Stock',
        method: 'POST',
        url: '{{baseUrl}}/returns/{{returnId}}/refund',
        authToken: 'adminToken',
        body: { refundTo: 'wallet', adminNote: 'Refunded to customer store credit' },
      }),
    ]),

    // ── 19. Auto-Reorder Subscriptions ────────────────────────────────────────
    folder('19. Auto-Reorder Subscriptions', [
      reqItem({
        name: 'Create Auto-Reorder Subscription',
        method: 'POST',
        url: '{{baseUrl}}/subscriptions',
        authToken: 'userToken',
        body: {
          items: [{ product: '{{productId}}', variantId: '{{variantId}}', quantity: 1 }],
          shippingAddress: {
            street:  '742 Evergreen Terrace',
            city:    'Los Angeles',
            state:   'CA',
            zip:     '90001',
            country: 'US',
            phone:   '+1-555-0199',
          },
          shippingMethod: 'standard',
          paymentMethod:  'wallet',
          interval:       'monthly',
        },
        test: ['if (res.data && res.data.subscription) pm.environment.set("subscriptionId", res.data.subscription._id);'],
      }),
      reqItem({ name: 'List My Subscriptions', url: '{{baseUrl}}/subscriptions', authToken: 'userToken' }),
      reqItem({
        name: 'Update Subscription Interval / Status',
        method: 'PATCH',
        url: '{{baseUrl}}/subscriptions/{{subscriptionId}}',
        authToken: 'userToken',
        body: { interval: 'biweekly', status: 'active' },
      }),
      reqItem({ name: 'Trigger Immediate Renewal Order', method: 'POST', url: '{{baseUrl}}/subscriptions/{{subscriptionId}}/run-now', authToken: 'userToken' }),
      reqItem({ name: 'Cancel Subscription', method: 'DELETE', url: '{{baseUrl}}/subscriptions/{{subscriptionId}}', authToken: 'userToken' }),
    ]),

    // ── 20. Notifications & Support Tickets ───────────────────────────────────
    folder('20. Notifications & Support Tickets', [
      reqItem({
        name: 'List My Notifications',
        url: '{{baseUrl}}/notifications?page=1&limit=20',
        authToken: 'userToken',
        test: [
          'const list = res.data || [];',
          'if (Array.isArray(list) && list.length > 0) pm.environment.set("notificationId", list[0]._id);',
        ],
      }),
      reqItem({ name: 'Get Unread Notification Count', url: '{{baseUrl}}/notifications/unread-count', authToken: 'userToken' }),
      reqItem({ name: 'Mark Single Notification Read', method: 'PATCH', url: '{{baseUrl}}/notifications/{{notificationId}}/read', authToken: 'userToken' }),
      reqItem({ name: 'Mark All Notifications Read', method: 'PATCH', url: '{{baseUrl}}/notifications/read-all', authToken: 'userToken' }),
      reqItem({ name: 'Get Notification Preferences', url: '{{baseUrl}}/notifications/preferences', authToken: 'userToken' }),
      reqItem({
        name: 'Update Notification Preferences',
        method: 'PATCH',
        url: '{{baseUrl}}/notifications/preferences',
        authToken: 'userToken',
        body: { inApp: true, email: true, orderUpdates: true, promotions: false, stockAlerts: true },
      }),
      reqItem({ name: 'User Alias: Get My Notifications', url: '{{baseUrl}}/users/me/notifications', authToken: 'userToken' }),
      reqItem({ name: 'User Alias: Mark All Read', method: 'PATCH', url: '{{baseUrl}}/users/me/notifications/read-all', authToken: 'userToken' }),
      reqItem({ name: 'Delete Single Notification', method: 'DELETE', url: '{{baseUrl}}/notifications/{{notificationId}}', authToken: 'userToken' }),
      reqItem({ name: 'Clear Read Notifications', method: 'DELETE', url: '{{baseUrl}}/notifications', authToken: 'userToken' }),
      reqItem({
        name: 'Customer: Open Support Ticket',
        method: 'POST',
        url: '{{baseUrl}}/tickets',
        authToken: 'userToken',
        body: {
          orderId:  '{{orderId}}',
          category: 'shipping',
          priority: 'high',
          subject:  'Courier left package outside gate',
          message:  'Please ask the carrier to ring the bell on future deliveries.',
        },
        test: ['if (res.data && res.data.ticket) pm.environment.set("ticketId", res.data.ticket._id);'],
      }),
      reqItem({ name: 'List Support Tickets', url: '{{baseUrl}}/tickets?status=open', authToken: 'userToken' }),
      reqItem({ name: 'Get Support Ticket by ID', url: '{{baseUrl}}/tickets/{{ticketId}}', authToken: 'userToken' }),
      reqItem({
        name: 'Admin: Reply to Ticket',
        method: 'POST',
        url: '{{baseUrl}}/tickets/{{ticketId}}/messages',
        authToken: 'adminToken',
        body: { message: 'We have noted delivery instructions on your order and contacted the carrier.' },
      }),
      reqItem({
        name: 'Admin: Resolve Ticket',
        method: 'PATCH',
        url: '{{baseUrl}}/tickets/{{ticketId}}/status',
        authToken: 'adminToken',
        body: { status: 'resolved', priority: 'medium', resolutionNote: 'Carrier notified and customer updated.' },
      }),
    ]),

    // ── 21. Webhooks, Audit Logs, Analytics & Queues ──────────────────────────
    folder('21. Webhooks, Audit Logs & Analytics', [
      reqItem({
        name: 'Register Outbound Webhook',
        method: 'POST',
        url: '{{baseUrl}}/webhooks',
        authToken: 'adminToken',
        body: {
          url:         'https://webhook.site/00000000-0000-0000-0000-000000000000',
          events:      ['order.created', 'order.paid', 'return.requested'],
          description: 'Main ERP Integration Webhook',
        },
        test: ['if (res.data && res.data._id) pm.environment.set("webhookId", res.data._id);'],
      }),
      reqItem({ name: 'List Webhook Subscriptions', url: '{{baseUrl}}/webhooks?page=1&limit=10', authToken: 'adminToken' }),
      reqItem({ name: 'Get Webhook Subscription by ID', url: '{{baseUrl}}/webhooks/{{webhookId}}', authToken: 'adminToken' }),
      reqItem({
        name: 'Update Webhook Subscription',
        method: 'PATCH',
        url: '{{baseUrl}}/webhooks/{{webhookId}}',
        authToken: 'adminToken',
        body: { events: ['*'], isActive: true },
      }),
      reqItem({ name: 'Trigger Test Webhook Ping', method: 'POST', url: '{{baseUrl}}/webhooks/{{webhookId}}/test', authToken: 'adminToken' }),
      reqItem({ name: 'Delete Webhook Subscription', method: 'DELETE', url: '{{baseUrl}}/webhooks/{{webhookId}}', authToken: 'adminToken' }),
      reqItem({
        name: 'Admin: Query Audit Logs',
        url: '{{baseUrl}}/audit-logs?page=1&limit=20',
        authToken: 'adminToken',
        test: [
          'const list = res.data || [];',
          'if (Array.isArray(list) && list.length > 0) pm.environment.set("auditLogId", list[0]._id);',
        ],
      }),
      reqItem({ name: 'Admin: Get Audit Log by ID', url: '{{baseUrl}}/audit-logs/{{auditLogId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Analytics: Dashboard KPIs', url: '{{baseUrl}}/analytics/dashboard', authToken: 'adminToken' }),
      reqItem({ name: 'Analytics: Revenue Chart (Daily)', url: '{{baseUrl}}/analytics/revenue?period=daily', authToken: 'adminToken' }),
      reqItem({ name: 'Analytics: Top Products', url: '{{baseUrl}}/analytics/top-products?limit=10', authToken: 'adminToken' }),
      reqItem({ name: 'Analytics: Top Categories', url: '{{baseUrl}}/analytics/top-categories', authToken: 'adminToken' }),
      reqItem({ name: 'Analytics: User Growth', url: '{{baseUrl}}/analytics/user-growth', authToken: 'adminToken' }),
      reqItem({ name: 'Analytics: Conversion Funnel', url: '{{baseUrl}}/analytics/funnel', authToken: 'adminToken' }),
      reqItem({ name: 'Analytics: Retention Cohorts', url: '{{baseUrl}}/analytics/cohorts', authToken: 'adminToken' }),
      reqItem({ name: 'Bull Board Queues UI (Admin)', hostVar: '{{rootUrl}}', url: '{{rootUrl}}/admin/queues', authToken: 'adminToken' }),
    ]),

    // ── 22. Destructive & Cleanup Endpoints (Run Last!) ───────────────────────
    folder('22. Destructive & Cleanup (Run Last)', [
      reqItem({ name: 'GDPR: Export My Data', url: '{{baseUrl}}/users/me/export-data', authToken: 'userToken' }),
      reqItem({ name: 'GDPR: Anonymize & Erase Account', method: 'POST', url: '{{baseUrl}}/users/me/erase', authToken: 'userToken' }),
      reqItem({ name: 'Soft-Deactivate My Account', method: 'DELETE', url: '{{baseUrl}}/users/me', authToken: 'userToken' }),
      reqItem({ name: 'Admin: Deactivate Gift Card', method: 'PATCH', url: '{{baseUrl}}/gift-cards/admin/{{giftCardId}}/deactivate', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete Bundle', method: 'DELETE', url: '{{baseUrl}}/bundles/{{bundleId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete Flash Sale', method: 'DELETE', url: '{{baseUrl}}/flash-sales/{{flashSaleId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete Coupon', method: 'DELETE', url: '{{baseUrl}}/coupons/{{couponId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete Primary Product', method: 'DELETE', url: '{{baseUrl}}/products/{{productId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete Category', method: 'DELETE', url: '{{baseUrl}}/categories/{{categoryId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete Tax Rule', method: 'DELETE', url: '{{baseUrl}}/tax-rules/{{taxRuleId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete Feature Flag', method: 'DELETE', url: '{{baseUrl}}/feature-flags/subscriptions', authToken: 'adminToken' }),
      reqItem({ name: 'Admin: Delete User', method: 'DELETE', url: '{{baseUrl}}/users/{{userId}}', authToken: 'adminToken' }),
      reqItem({ name: 'Revoke All Customer Sessions (keepCurrent)', method: 'DELETE', url: '{{baseUrl}}/auth/sessions?keepCurrent=true', authToken: 'userToken' }),
      reqItem({ name: 'Revoke All Customer Sessions', method: 'DELETE', url: '{{baseUrl}}/auth/sessions', authToken: 'userToken' }),
      reqItem({ name: 'Logout Customer', method: 'POST', url: '{{baseUrl}}/auth/logout', authToken: 'userToken' }),
    ]),
  ],
};

// ── Environment Definition ────────────────────────────────────────────────────

const environment = {
  id:     'ecom-api-env-v2',
  name:   'E-Commerce Local Environment',
  values: DEFAULT_VARS.map(([key, value]) => ({ key, value, enabled: true })),
  _postman_variable_scope: 'environment',
};

// ── Write Outputs ─────────────────────────────────────────────────────────────

const outputDir = path.join(__dirname, '..', 'postman');
fs.mkdirSync(outputDir, { recursive: true });

const collectionPath  = path.join(outputDir, 'ecommerce-backend.postman_collection.json');
const environmentPath = path.join(outputDir, 'ecommerce-backend.postman_environment.json');

fs.writeFileSync(collectionPath,  JSON.stringify(collection,  null, 2));
fs.writeFileSync(environmentPath, JSON.stringify(environment, null, 2));

const totalRequests = collection.item.reduce((sum, f) => sum + f.item.length, 0);
console.log(`Postman collection (${collection.item.length} folders, ${totalRequests} requests) & environment generated successfully!`);

// ── Optional Live Sync via Postman REST API (--sync) ──────────────────────────

async function postmanRequest(endpoint, { method = 'GET', apiKey, body = null } = {}) {
  const res = await fetch(`https://api.getpostman.com${endpoint}`, {
    method,
    headers: {
      'X-Api-Key':    apiKey,
      'Content-Type': 'application/json',
    },
    ...(body !== null && { body: JSON.stringify(body) }),
  });

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const detail = data?.error?.message || data?.message || text || res.statusText;
    throw new Error(`Postman API ${method} ${endpoint} failed (${res.status}): ${detail}`);
  }

  return data;
}

function mergeEnvironmentValues(templateValues, existingValues = []) {
  const existingMap = new Map(existingValues.map((v) => [v.key, v]));
  const merged = templateValues.map((tpl) => {
    const prev = existingMap.get(tpl.key);
    if (prev && prev.value !== undefined && prev.value !== '') {
      return {
        key:     tpl.key,
        value:   prev.value,
        enabled: prev.enabled !== undefined ? prev.enabled : true,
      };
    }
    return tpl;
  });

  // Preserve any custom variables the user added directly in Postman
  const templateKeys = new Set(templateValues.map((t) => t.key));
  for (const prev of existingValues) {
    if (!templateKeys.has(prev.key)) {
      merged.push(prev);
    }
  }
  return merged;
}

async function syncToPostman() {
  const apiKey        = process.env.POSTMAN_API_KEY?.trim();
  const workspaceId   = process.env.POSTMAN_WORKSPACE_ID?.trim();
  const resetEnv      = process.argv.includes('--reset-env');
  let collectionUid   = process.env.POSTMAN_COLLECTION_UID?.trim();
  let environmentUid  = process.env.POSTMAN_ENVIRONMENT_UID?.trim();

  if (!apiKey) {
    console.error('\n❌ POSTMAN_API_KEY is missing in your .env file.');
    console.error('   Generate one in Postman -> Settings -> API keys -> Generate API Key,');
    console.error('   then add POSTMAN_API_KEY=PMAK-... to .env and run npm run postman:sync.\n');
    process.exit(1);
  }

  const wsQuery = workspaceId ? `?workspace=${encodeURIComponent(workspaceId)}` : '';

  // 1. Sync Collection (update in-place if found/configured, otherwise create once)
  const apiCollectionPayload = {
    collection: {
      info: {
        name:        collection.info.name,
        description: collection.info.description,
        schema:      collection.info.schema,
      },
      auth:     collection.auth,
      variable: collection.variable,
      item:     collection.item,
    },
  };

  if (!collectionUid) {
    const listRes = await postmanRequest(`/collections${wsQuery}`, { apiKey });
    const match   = (listRes.collections || []).find((c) => c.name === collection.info.name);
    if (match) collectionUid = match.uid;
  }

  let createdColUid = null;
  if (collectionUid) {
    await postmanRequest(`/collections/${collectionUid}`, {
      method: 'PUT',
      apiKey,
      body:   apiCollectionPayload,
    });
    console.log(`✅ Updated existing Postman collection in-place (UID: ${collectionUid})`);
  } else {
    const created = await postmanRequest(`/collections${wsQuery}`, {
      method: 'POST',
      apiKey,
      body:   apiCollectionPayload,
    });
    collectionUid = created.collection?.uid;
    createdColUid = collectionUid;
    console.log(`✅ Created new Postman collection (UID: ${collectionUid})`);
  }

  // 2. Sync Environment (merge non-empty values so active tokens aren't wiped)
  if (!environmentUid) {
    const listEnv = await postmanRequest(`/environments${wsQuery}`, { apiKey });
    const match   = (listEnv.environments || []).find((e) => e.name === environment.name);
    if (match) environmentUid = match.uid;
  }

  let createdEnvUid = null;
  if (environmentUid) {
    let valuesToSave = environment.values;
    if (!resetEnv) {
      const current = await postmanRequest(`/environments/${environmentUid}`, { apiKey });
      valuesToSave = mergeEnvironmentValues(
        environment.values,
        current.environment?.values || []
      );
    }

    await postmanRequest(`/environments/${environmentUid}`, {
      method: 'PUT',
      apiKey,
      body: {
        environment: {
          name:   environment.name,
          values: valuesToSave,
        },
      },
    });
    console.log(
      `✅ Updated existing Postman environment in-place (UID: ${environmentUid}${resetEnv ? ', reset values' : ', preserved active tokens'})`
    );
  } else {
    const created = await postmanRequest(`/environments${wsQuery}`, {
      method: 'POST',
      apiKey,
      body: {
        environment: {
          name:   environment.name,
          values: environment.values,
        },
      },
    });
    environmentUid = created.environment?.uid;
    createdEnvUid = environmentUid;
    console.log(`✅ Created new Postman environment (UID: ${environmentUid})`);
  }

  if (createdColUid || createdEnvUid) {
    console.log('\n💡 Add these to your .env to pin sync directly to these UIDs:');
    if (createdColUid) console.log(`   POSTMAN_COLLECTION_UID=${createdColUid}`);
    if (createdEnvUid) console.log(`   POSTMAN_ENVIRONMENT_UID=${createdEnvUid}`);
  }
}

if (process.argv.includes('--sync')) {
  syncToPostman().catch((err) => {
    console.error(`\n❌ ${err.message}\n`);
    process.exit(1);
  });
}
