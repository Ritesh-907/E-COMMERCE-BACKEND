'use strict';

/**
 * docs/swagger.js — Role-Separated Swagger / OpenAPI Documentation Setup
 * =========================================================================
 * Serves the complete OpenAPI 3.0 spec PLUS dedicated Swagger UIs per role
 * so Users, Sellers, and Admins only see the endpoints relevant to them:
 *
 *   GET /api/v1/docs          — All Endpoints (with top-bar role selector)
 *   GET /api/v1/docs/user     — Customer / User & Public API
 *   GET /api/v1/docs/seller   — Seller / Marketplace API
 *   GET /api/v1/docs/admin    — Admin Operations API
 *
 * Raw JSON specs:
 *   GET /api/v1/docs.json
 *   GET /api/v1/docs.yaml
 *   GET /api/v1/docs/user.json
 *   GET /api/v1/docs/seller.json
 *   GET /api/v1/docs/admin.json
 */

const path   = require('path');
const fs     = require('fs');
const YAML   = require('js-yaml');
const logger = require('../utils/logger');

// ── Load the spec from openapi.yaml (once at startup) ─────────────────────────

const YAML_PATH = path.join(__dirname, 'openapi.yaml');

let swaggerSpec;

try {
  const yamlContent = fs.readFileSync(YAML_PATH, 'utf8');
  swaggerSpec       = YAML.load(yamlContent);
} catch (err) {
  logger.warn('Failed to load openapi.yaml — Swagger UI will be empty', {
    error: err.message,
    path:  YAML_PATH,
  });
  swaggerSpec = {
    openapi: '3.0.0',
    info:    { title: 'E-Commerce API', version: '1.0.0' },
    paths:   {},
  };
}

// ── Role Classification Rules ─────────────────────────────────────────────────

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const ROLE_META = {
  all: {
    title:       'E-Commerce API — All Endpoints',
    color:       '#1a1a2e',
    description: 'Complete API reference across Customer, Seller, and Admin endpoints.',
  },
  user: {
    title:       'E-Commerce API — User / Customer Docs',
    color:       '#0f766e',
    description: 'Public discovery, customer auth, profile, cart, wishlist, checkout, orders, payments, wallet, loyalty, gift cards, alerts, subscriptions, and support tickets.',
  },
  seller: {
    title:       'E-Commerce API — Seller / Marketplace Docs',
    color:       '#4338ca',
    description: 'Seller onboarding, storefront profile, product & bundle management, bulk CSV/JSON import/export, sub-order fulfillment, and payout requests.',
  },
  admin: {
    title:       'E-Commerce API — Admin Operations Docs',
    color:       '#991b1b',
    description: 'Platform management: users, categories, products, order fulfillment & refunds, coupons, flash sales, seller approvals & payouts, feature flags, currencies, tax rules, support disputes, and analytics.',
  },
};

function getRolesForOperation(pathKey, method) {
  const m = method.toLowerCase();

  // Health & Auth
  if (pathKey.startsWith('/health')) return ['user', 'seller', 'admin'];
  if (pathKey === '/auth/register' || pathKey.startsWith('/auth/verify-email') || pathKey === '/auth/resend-verification' || pathKey.startsWith('/auth/google')) {
    return ['user', 'seller'];
  }
  if (pathKey.startsWith('/auth/')) return ['user', 'seller', 'admin'];

  // Users & GDPR Privacy
  if (pathKey.startsWith('/users/me')) return ['user', 'seller'];
  if (pathKey === '/users' || pathKey === '/users/{id}') return ['admin'];

  // Products & Q&A & Discovery
  if (pathKey === '/products') {
    if (m === 'get') return ['user', 'seller', 'admin'];
    return ['seller', 'admin'];
  }
  if (pathKey === '/products/{id}') {
    if (m === 'get') return ['user', 'seller', 'admin'];
    if (m === 'patch') return ['seller', 'admin'];
    if (m === 'delete') return ['admin'];
  }
  if (pathKey === '/products/recommendations/recently-viewed') return ['user'];
  if (pathKey === '/products/{productId}/questions') {
    if (m === 'get') return ['user', 'seller', 'admin'];
    return ['user', 'seller', 'admin'];
  }
  if (pathKey.startsWith('/products/')) return ['user', 'seller', 'admin'];

  // Categories
  if (pathKey.startsWith('/categories')) {
    return m === 'get' ? ['user', 'seller', 'admin'] : ['admin'];
  }

  // Orders
  if (pathKey.startsWith('/orders/admin')) return ['admin'];
  if (pathKey === '/orders/{id}' || pathKey === '/orders/{id}/invoice') {
    return ['user', 'admin'];
  }
  if (pathKey.startsWith('/orders')) return ['user'];

  // Cart, Wishlist, Alerts, Subscriptions, GiftCards, Loyalty
  if (
    pathKey.startsWith('/cart') ||
    pathKey.startsWith('/wishlist') ||
    pathKey.startsWith('/alerts') ||
    pathKey.startsWith('/subscriptions') ||
    pathKey.startsWith('/gift-cards') ||
    pathKey.startsWith('/loyalty')
  ) {
    return ['user'];
  }

  // Reviews
  if (pathKey.startsWith('/reviews') || pathKey.includes('/reviews')) {
    if (m === 'delete') return ['user', 'admin'];
    return ['user'];
  }

  // Coupons
  if (pathKey === '/coupons/validate') return ['user'];
  if (pathKey.startsWith('/coupons')) return ['admin'];

  // Payments
  if (pathKey === '/payments/create-intent') return ['user'];
  if (pathKey.startsWith('/payments')) return ['admin'];

  // Analytics
  if (pathKey.startsWith('/analytics')) return ['admin'];

  // Notifications
  if (pathKey.startsWith('/notifications')) return ['user', 'seller', 'admin'];

  // Wallet
  if (pathKey.startsWith('/wallet/admin')) return ['admin'];
  if (pathKey.startsWith('/wallet')) return ['user'];

  // Marketplace Sellers
  if (pathKey.startsWith('/sellers/admin')) return ['admin'];
  if (pathKey.startsWith('/sellers/me')) return ['seller'];
  if (pathKey === '/sellers/apply') return ['user', 'seller'];
  if (pathKey.startsWith('/sellers')) return ['user', 'seller', 'admin'];

  // Feature Flags
  if (pathKey.startsWith('/feature-flags')) {
    return m === 'get' ? ['user', 'seller', 'admin'] : ['admin'];
  }

  // Bulk Import/Export
  if (pathKey.startsWith('/bulk')) return ['seller', 'admin'];

  // Flash Sales
  if (pathKey === '/flash-sales/active') return ['user', 'seller', 'admin'];
  if (pathKey.startsWith('/flash-sales')) return ['admin'];

  // Bundles
  if (pathKey === '/bundles/{id}/add-to-cart') return ['user'];
  if (pathKey === '/bundles') return m === 'get' ? ['user', 'seller', 'admin'] : ['seller', 'admin'];
  if (pathKey.startsWith('/bundles')) return m === 'get' ? ['user', 'seller', 'admin'] : ['seller', 'admin'];

  // Currencies
  if (pathKey.startsWith('/currencies/admin')) return ['admin'];
  if (pathKey.startsWith('/currencies')) return ['user', 'seller', 'admin'];

  // Regional Tax Rules
  if (pathKey === '/tax-rules/preview') return ['user', 'seller', 'admin'];
  if (pathKey.startsWith('/tax-rules')) return ['admin'];

  // Support Tickets
  if (pathKey === '/tickets/{id}/status') return ['admin'];
  if (pathKey.startsWith('/tickets')) return ['user', 'admin'];

  return ['user', 'seller', 'admin'];
}

function buildRoleSpec(baseSpec, role) {
  if (!role || role === 'all') {
    return baseSpec;
  }

  const filteredPaths = {};
  const usedTags = new Set();

  for (const [pathKey, pathItem] of Object.entries(baseSpec.paths || {})) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    const keptOps = {};

    for (const method of HTTP_METHODS) {
      const op = pathItem[method];
      if (!op) continue;
      if (getRolesForOperation(pathKey, method).includes(role)) {
        keptOps[method] = op;
        (op.tags || []).forEach((t) => usedTags.add(t));
      }
    }

    if (Object.keys(keptOps).length > 0) {
      if (pathItem.parameters) keptOps.parameters = pathItem.parameters;
      filteredPaths[pathKey] = keptOps;
    }
  }

  const meta = ROLE_META[role];
  const switcherLinks =
    '**Quick Switch:** [All Docs](/api/v1/docs/) · [User Docs](/api/v1/docs/user/) · [Seller Docs](/api/v1/docs/seller/) · [Admin Docs](/api/v1/docs/admin/)';

  return {
    ...baseSpec,
    info: {
      ...baseSpec.info,
      title:       meta.title,
      description: `${switcherLinks}\n\n${meta.description}\n\n${baseSpec.info?.description || ''}`,
    },
    tags: (baseSpec.tags || []).filter((t) => usedTags.has(t.name)),
    paths: filteredPaths,
  };
}

function buildUiOptions(role, specUrl) {
  const meta = ROLE_META[role] || ROLE_META.all;
  const label = role === 'all' ? 'All Roles' : role.toUpperCase();

  return {
    swaggerOptions: {
      url:                  specUrl,
      persistAuthorization: true,
      docExpansion:         'list',
      filter:               true,
      tryItOutEnabled:      true,
      requestInterceptor: (request) => {
        if (request.body && !request.headers['Content-Type']) {
          request.headers['Content-Type'] = 'application/json';
        }
        return request;
      },
    },

    customSiteTitle: meta.title,

    customCss: `
      .swagger-ui .topbar {
        background-color: ${meta.color};
        padding: 8px 20px;
      }
      .swagger-ui .topbar .download-url-wrapper { display: none; }
      .swagger-ui .topbar-wrapper .link img    { display: none; }
      .swagger-ui .topbar-wrapper .link::after {
        content: '🛒 E-Commerce API (${label})';
        color: #fff;
        font-weight: bold;
        font-size: 1.05em;
        letter-spacing: 0.4px;
      }
      .swagger-ui .opblock-tag {
        font-size: 1em;
        border-bottom: 1px solid #e8e8e8;
      }
      .swagger-ui .try-out__btn {
        border-color: #49cc90;
        color: #49cc90;
      }
    `,
  };
}

// ── setupSwagger ──────────────────────────────────────────────────────────────

/**
 * Mount Swagger UI and raw spec endpoints on the Express app.
 * Only active when NODE_ENV !== 'production'.
 *
 * @param {import('express').Application} app
 */
function setupSwagger(app) {
  if (process.env.NODE_ENV === 'production') return;

  const swaggerUi = require('swagger-ui-express');

  const roleSpecs = {
    all:    buildRoleSpec(swaggerSpec, 'all'),
    user:   buildRoleSpec(swaggerSpec, 'user'),
    seller: buildRoleSpec(swaggerSpec, 'seller'),
    admin:  buildRoleSpec(swaggerSpec, 'admin'),
  };

  // Add switcher banner to full spec too
  roleSpecs.all = {
    ...roleSpecs.all,
    info: {
      ...roleSpecs.all.info,
      description:
        `**Role-Specific Docs:** [User / Customer](/api/v1/docs/user/) · [Seller / Marketplace](/api/v1/docs/seller/) · [Admin Operations](/api/v1/docs/admin/)\n\n` +
        (roleSpecs.all.info?.description || ''),
    },
  };

  // ── Raw JSON / YAML spec endpoints ──────────────────────────────────────────
  app.get('/api/v1/docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(JSON.stringify(roleSpecs.all, null, 2));
  });

  app.get('/api/v1/docs.yaml', (req, res) => {
    res.setHeader('Content-Type', 'text/yaml');
    res.sendFile(YAML_PATH);
  });

  for (const role of ['user', 'seller', 'admin']) {
    app.get(`/api/v1/docs/${role}.json`, (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(JSON.stringify(roleSpecs[role], null, 2));
    });

    // Redirect /docs/<role> -> /docs/<role>/ so relative ./swagger-ui-init.js resolves per role
    app.get(`/api/v1/docs/${role}`, (req, res, next) => {
      if (!req.originalUrl.split('?')[0].endsWith('/')) {
        return res.redirect(301, `/api/v1/docs/${role}/`);
      }
      return next();
    });

    const opts = buildUiOptions(role, `/api/v1/docs/${role}.json`);
    app.use(
      `/api/v1/docs/${role}`,
      swaggerUi.serveFiles(roleSpecs[role], opts),
      swaggerUi.setup(roleSpecs[role], opts)
    );
  }

  // ── Full Swagger UI (/api/v1/docs) — mounted AFTER /docs/{user,seller,admin} ─
  app.get('/api/v1/docs', (req, res, next) => {
    if (!req.originalUrl.split('?')[0].endsWith('/')) {
      return res.redirect(301, '/api/v1/docs/');
    }
    return next();
  });

  const allOpts = buildUiOptions('all', '/api/v1/docs.json');
  app.use(
    '/api/v1/docs',
    swaggerUi.serveFiles(roleSpecs.all, allOpts),
    swaggerUi.setup(roleSpecs.all, allOpts)
  );

  const port = process.env.PORT || 5000;

  logger.info('Swagger UI available', {
    all:    `http://localhost:${port}/api/v1/docs/`,
    user:   `http://localhost:${port}/api/v1/docs/user/`,
    seller: `http://localhost:${port}/api/v1/docs/seller/`,
    admin:  `http://localhost:${port}/api/v1/docs/admin/`,
    json:   `http://localhost:${port}/api/v1/docs.json`,
  });
}

module.exports = { setupSwagger, swaggerSpec, buildRoleSpec };
