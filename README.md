<p align="center">
  <img src="https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-4.x-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/MongoDB-7.x-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Redis-7.x-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/Stripe-12.x-635BFF?style=for-the-badge&logo=stripe&logoColor=white" alt="Stripe" />
  <img src="https://img.shields.io/badge/Socket.IO-4.x-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/BullMQ-6.x-FF6C37?style=for-the-badge" alt="BullMQ" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License" />
</p>

# 🛒 E-Commerce Backend API

> **Enterprise-ready, multi-vendor e-commerce REST & WebSocket API** built with Node.js, Express, MongoDB, Redis, BullMQ, Stripe, and Socket.IO — featuring MFA, API keys, store credit wallets, checkout reservations & idempotency, multi-vendor sub-order splitting & payouts, faceted discovery, Q&A, gift cards, loyalty points, flash sales, bundles, multi-currency, regional tax rules, i18n, GDPR privacy tools, support tickets, and full observability.

---

## 📑 Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Architecture](#-architecture)
- [Project Structure](#-project-structure)
- [Prerequisites & Getting Started](#-prerequisites--getting-started)
- [Environment Variables](#-environment-variables)
- [NPM Scripts](#-npm-scripts)
- [Standard Response & Error Format](#-standard-response--error-format)
- [Complete API Reference & Example Outputs](#-complete-api-reference--example-outputs) · [**Deep-Dive Learning Index (`LearnTopic/`)**](LearnTopic/README.md)
  - [1. Health, Probes & Metrics](#1-health-probes--metrics) — [Guide](LearnTopic/01-health-probes-metrics.md)
  - [2. Authentication & Sessions (`/auth`)](#2-authentication--sessions-auth) — [Guide](LearnTopic/02-auth-sessions.md)
  - [3. Multi-Factor Authentication (`/mfa`)](#3-multi-factor-authentication-mfa) — [Guide](LearnTopic/03-mfa-totp.md)
  - [4. API Keys (`/api-keys`)](#4-api-keys-api-keys) — [Guide](LearnTopic/04-api-keys.md)
  - [5. Users, Addresses & GDPR Privacy (`/users`)](#5-users-addresses--gdpr-privacy-users) — [Guide](LearnTopic/05-users-gdpr-privacy.md)
  - [6. Products, Variants, Wholesale & Discovery (`/products`)](#6-products-variants-wholesale--discovery-products) — [Guide](LearnTopic/06-products-discovery.md)
  - [7. Product Q&A (`/products/:productId/questions`)](#7-product-qa-productsproductidquestions) — [Guide](LearnTopic/07-product-qa.md)
  - [8. Reviews (`/reviews` & `/products/:productId/reviews`)](#8-reviews-reviews--productsproductidreviews) — [Guide](LearnTopic/08-reviews.md)
  - [9. Categories (`/categories`)](#9-categories-categories) — [Guide](LearnTopic/09-categories.md)
  - [10. Shopping Cart (`/cart`)](#10-shopping-cart-cart) — [Guide](LearnTopic/10-shopping-cart.md)
  - [11. Wishlist (`/wishlist`)](#11-wishlist-wishlist) — [Guide](LearnTopic/11-wishlist.md)
  - [12. Orders, Shipping Quotes, Reservations & Invoices (`/orders`)](#12-orders-shipping-quotes-reservations--invoices-orders) — [Guide](LearnTopic/12-orders-reservations-invoices.md)
  - [13. Payments & Stripe Webhooks (`/payments`)](#13-payments--stripe-webhooks-payments) — [Guide](LearnTopic/13-payments-stripe-webhooks.md)
  - [14. Returns & Refunds RMA (`/returns`)](#14-returns--refunds-rma-returns) — [Guide](LearnTopic/14-returns-rma.md)
  - [15. Notifications & Preferences (`/notifications`)](#15-notifications--preferences-notifications) — [Guide](LearnTopic/15-notifications.md)
  - [16. Store Credit / Wallet (`/wallet`)](#16-store-credit--wallet-wallet) — [Guide](LearnTopic/16-wallet-store-credit.md)
  - [17. Back-in-Stock & Price-Drop Alerts (`/alerts`)](#17-back-in-stock--price-drop-alerts-alerts) — [Guide](LearnTopic/17-stock-price-alerts.md)
  - [18. Multi-Vendor Marketplace (`/sellers`)](#18-multi-vendor-marketplace-sellers) — [Guide](LearnTopic/18-multi-vendor-marketplace.md)
  - [19. Coupons (`/coupons`)](#19-coupons-coupons) — [Guide](LearnTopic/19-coupons.md)
  - [20. Gift Cards (`/gift-cards`)](#20-gift-cards-gift-cards) — [Guide](LearnTopic/20-gift-cards.md)
  - [21. Loyalty Rewards (`/loyalty`)](#21-loyalty-rewards-loyalty) — [Guide](LearnTopic/21-loyalty-rewards.md)
  - [22. Flash Sales (`/flash-sales`)](#22-flash-sales-flash-sales) — [Guide](LearnTopic/22-flash-sales.md)
  - [23. Product Bundles (`/bundles`)](#23-product-bundles-bundles) — [Guide](LearnTopic/23-product-bundles.md)
  - [24. Auto-Reorder Subscriptions (`/subscriptions`)](#24-auto-reorder-subscriptions-subscriptions) — [Guide](LearnTopic/24-subscriptions.md)
  - [25. Bulk CSV/JSON Import & Export (`/bulk`)](#25-bulk-csvjson-import--export-bulk) — [Guide](LearnTopic/25-bulk-import-export.md)
  - [26. Feature Flags (`/feature-flags`)](#26-feature-flags-feature-flags) — [Guide](LearnTopic/26-feature-flags.md)
  - [27. Multi-Currency (`/currencies`)](#27-multi-currency-currencies) — [Guide](LearnTopic/27-multi-currency.md)
  - [28. Regional Tax Rules (`/tax-rules`)](#28-regional-tax-rules-tax-rules) — [Guide](LearnTopic/28-regional-tax-rules.md)
  - [29. Support Tickets & Disputes (`/tickets`)](#29-support-tickets--disputes-tickets) — [Guide](LearnTopic/29-support-tickets.md)
  - [30. Outbound Webhooks (`/webhooks`)](#30-outbound-webhooks-webhooks) — [Guide](LearnTopic/30-outbound-webhooks.md)
  - [31. Audit Logs (`/audit-logs`)](#31-audit-logs-audit-logs) — [Guide](LearnTopic/31-audit-logs.md)
  - [32. Analytics, Funnel & Cohorts (`/analytics`)](#32-analytics-funnel--cohorts-analytics) — [Guide](LearnTopic/32-analytics-funnel-cohorts.md)
- [Database Models](#-database-models)
- [Real-time (WebSockets)](#-real-time-websockets)
- [Background Jobs](#-background-jobs)
- [Middleware Pipeline](#-middleware-pipeline)
- [Testing](#-testing)
- [API Documentation (Swagger)](#-api-documentation-swagger)
- [Server Logs & Terminal Queries](#-server-logs--terminal-queries)

---

## ✨ Features

| Domain | Capabilities |
|--------|-------------|
| **Auth & Security** | JWT access + httpOnly refresh tokens, multi-device session revocation, Google OAuth 2.0, TOTP MFA + backup codes, scoped machine API keys (`X-API-Key`), Helmet, XSS/NoSQL sanitization, HPP, Redis-backed rate limiting |
| **Catalog & Discovery** | Products with multi-SKU variants, wholesale tiered bulk pricing (`bulkPricing`), `$facet` search with category/brand/price/rating/stock counts, prefix autocomplete, recently viewed tracking, co-purchase recommendations, product Q&A |
| **Checkout & Payments** | Idempotency (`Idempotency-Key`), 15-minute atomic stock reservations (`StockReservation`), tiered/zone shipping quotes, Stripe PaymentIntents + webhooks, Store Credit Wallet (`Wallet` + `WalletTransaction`), Gift Cards, downloadable PDF/HTML/JSON invoices |
| **Multi-Vendor Marketplace** | Seller KYC onboarding & public storefronts (`/sellers`), automatic per-seller `SubOrder` splitting, commission ledger, vendor fulfillment & parent order sync, Stripe Connect / Wallet payouts, seller analytics |
| **Retention & Promotions** | Percentage/fixed coupons, scheduled Flash Sales with per-user & total quota limits, curated Product Bundles, Loyalty points & tiers (`bronze` → `platinum`), recurring Auto-Reorder Subscriptions, Abandoned Cart recovery |
| **Global Commerce** | Multi-currency exchange rates (`?currency=EUR` / `X-Currency`), regional country/state VAT & sales tax rules (`TaxRule`), i18n translations on products & categories (`?lang=es` / `Accept-Language`) |
| **Operations & Compliance** | Dynamic Feature Flags (`requireFeature`), Bulk CSV/JSON product import & catalog/order export, Support Tickets & order disputes, Outbound HMAC-SHA256 Webhooks, Audit Logs, GDPR portable data export & account anonymization |
| **Observability & Jobs** | Kubernetes `/health/live` & `/health/ready`, Prometheus `/metrics`, BullMQ + Bull Board `/admin/queues`, Socket.IO real-time notifications & order chat, Winston correlation logs |

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| **Runtime & Framework** | Node.js 18+, Express 4.x |
| **Database** | MongoDB (Mongoose 7.x ODM) |
| **Cache & Queues** | Redis (`ioredis`), BullMQ + `@bull-board/express`, `node-cron` |
| **Payments** | Stripe SDK (`stripe`) + custom Wallet & Gift Card ledgers |
| **Auth** | `jsonwebtoken`, `passport` (JWT + Google OAuth 2.0), `speakeasy` + `qrcode` (MFA), `bcryptjs` |
| **Real-Time** | Socket.IO 4.x (`@socket.io/redis-adapter`) |
| **Storage & Email** | Multer (memory), Cloudinary, AWS S3, Local fallback, Nodemailer |
| **Docs & Monitoring** | OpenAPI 3.0 (`swagger-ui-express`, `js-yaml`), `prom-client`, `winston`, `morgan` |
| **Testing** | Jest 29, Supertest, `mongodb-memory-server`, Faker |

---

## 🏗 Architecture

```
┌───────────────────────────────────────────────────────────────────────────┐
│                         Clients (Web / Mobile / Webhooks)                 │
│                REST (/api/v1/*)         WebSocket (Socket.IO)             │
└──────────────────────────┬──────────────────────────────┬─────────────────┘
                           ▼                              ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                    Express App & Middleware Pipeline                      │
│  helmet → sanitize → gzip → cors → stripe raw / bulk json → locale →      │
│  requestId → metrics → rateLimit → protect / optionalAuth → validate      │
└──────────────────────────┬────────────────────────────────────────────────┘
                           ▼
┌───────────────────────────────────────────────────────────────────────────┐
│             Controllers  ──►  Services  ──►  Mongoose Models              │
│   EventBus (Redis Pub/Sub + EventEmitter)   BullMQ Workers & node-cron    │
└───────────┬──────────────────────────┬─────────────────────────┬──────────┘
            ▼                          ▼                         ▼
       [MongoDB]                    [Redis]                  [Stripe]
```

---

## 📁 Project Structure

```text
ecommerce-backend/
├── LearnTopic/                  # 32 deep-dive architecture & implementation guides + README.md
├── scripts/
│   ├── seed.js                  # Seed sample data
│   ├── createAdmin.js           # Interactive admin creator
│   ├── resetDatabase.js         # Drop collections (dev only)
│   └── generatePostman.js       # Postman collection generator
├── src/
│   ├── app.js                   # Express app factory
│   ├── server.js                # Entry point (DB, Redis, Socket.IO, cron/BullMQ)
│   ├── config/                  # db, redis, jwt, passport, cors, rateLimit, metrics, bullBoard, aws, cloudinary
│   ├── models/                  # 28 Mongoose models (User, Product, Order, SubOrder, Wallet, GiftCard, etc.)
│   ├── routes/                  # 32 domain routers + central index.js
│   ├── controllers/             # Thin HTTP handlers
│   ├── services/                # Business logic (order, wallet, marketplace, discovery, privacy, tax, currency, etc.)
│   ├── middleware/              # auth, authorize, ownership, validate, idempotency, featureFlag, locale, audit, cache, etc.
│   ├── validators/              # Joi schemas
│   ├── sockets/                 # Socket.IO handlers (notifications + order support chat)
│   ├── events/                  # EventBus (Redis Pub/Sub) + order/product/user event listeners
│   ├── jobs/                    # cleanup, inventory, analytics, email (BullMQ), abandonedCart, subscription, webhook
│   ├── docs/                    # openapi.yaml + swagger.js
│   └── utils/                   # AppError, asyncHandler, apiFeatures, constants, enums, pagination, response, logger
└── tests/
    ├── unit/                    # helpers.test.js
    └── integration/             # auth, apiKey, mfa, product, observability, phase5, phase6, phase8, phase9..14
```

---

## 📋 Prerequisites & Getting Started

- **Node.js** `>= 18.x`, **npm** `>= 9.x`
- **MongoDB** `>= 6.x`
- **Redis** `>= 7.x` *(optional — app degrades gracefully without Redis)*

```bash
npm install
cp .env.example .env
npm run seed          # Optional: seed sample data
npm run create-admin  # Optional: create first admin interactively
npm run dev           # Starts server on http://localhost:5000
```

---

## 🔐 Environment Variables

| Variable | Purpose | Default / Example |
|----------|---------|-------------------|
| `PORT` | HTTP server port | `5000` |
| `NODE_ENV` | Runtime mode | `development` / `production` / `test` |
| `CLIENT_URL` | Frontend origin (CORS + email links) | `http://localhost:3000` |
| `MONGO_URI` | MongoDB connection string | `mongodb://localhost:27017/ecommerce` |
| `REDIS_URL` | Redis connection URL (cache & fallback for queues) | `redis://127.0.0.1:6379` |
| `BULLMQ_REDIS_URL` | Dedicated Redis/Upstash URL (`rediss://`, `noeviction`) for BullMQ queues | _(falls back to `REDIS_URL`)_ |
| `USE_BULLMQ_SCHEDULERS` | Use BullMQ `upsertJobScheduler` instead of `node-cron` | `true` |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | JWT signing secrets | 32+ char secret |
| `JWT_EXPIRE` / `JWT_REFRESH_EXPIRE` | Token lifetimes | `15m` / `7d` |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Stripe API & webhook verification | `sk_test_...` / `whsec_...` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Outbound email SMTP | Mailtrap / SendGrid |
| `CLOUD_NAME`, `CLOUD_API_KEY`, `CLOUD_API_SECRET` | Cloudinary media uploads | Optional |
| `AWS_ACCESS_KEY`, `AWS_SECRET_KEY`, `AWS_BUCKET`, `AWS_REGION` | S3 media uploads | Optional |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 | Optional |
| `TAX_RATE`, `FREE_SHIPPING_THRESHOLD`, `SHIPPING_COST` | Pricing fallbacks | `0.10`, `500`, `10` |
| `DEFAULT_PLATFORM_COMMISSION_RATE` | Marketplace default commission | `0.10` |
| `STOCK_RESERVATION_MINUTES` | Checkout stock hold TTL | `15` |
| `ABANDONED_CART_MINUTES` | Idle cart reminder delay | `120` |

---

## 📜 NPM Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start dev server with `nodemon` |
| `npm start` | Start production server (`node src/server.js`) |
| `npm test` | Run all Jest unit + integration tests |
| `npm run test:unit` / `test:integration` / `test:e2e` | Run specific test layers |
| `npm run test:coverage` | Generate Jest coverage report |
| `npm run seed` / `seed:clear` | Seed or clear sample data |
| `npm run create-admin` | Interactive admin user creation |
| `npm run reset-db` | Drop all database collections (dev only) |

---

## 📦 Standard Response & Error Format

- **Single / Action (`successResponse` / `createdResponse`)**:
  ```json
  { "success": true, "message": "Success", "data": { "...": "..." } }
  ```
- **Paginated (`paginatedResponse`)**:
  ```json
  {
    "success": true,
    "message": "Success",
    "count": 20,
    "pagination": { "total": 42, "page": 1, "limit": 20, "totalPages": 3, "hasNextPage": true, "hasPrevPage": false },
    "data": [ "..." ]
  }
  ```
- **Error (`errorHandler`)**:
  ```json
  { "success": false, "message": "Human-readable error message" }
  ```

---

## 📖 Complete API Reference & Example Outputs

> **Base URL**: `/api/v1` (except top-level probes `/health`, `/metrics`, and `/admin/queues`).
>
> **Legend**: `Public` = No token required · `🔒` = Bearer JWT or `X-API-Key` · `👑` = `admin` / `super-admin` · `🏪` = `seller`

---

### 1. Health, Probes & Metrics

> **Deep Dive Guide:** [How Health Probes & Metrics work internally](LearnTopic/01-health-probes-metrics.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/health` & `/api/v1/health` & `/api/v1/health/live` & `/health/live` | Public | Fast Kubernetes/Docker liveness probe with process uptime and memory usage |
| `GET` | `/health/ready` & `/api/v1/health/ready` | Public | Readiness probe pinging MongoDB and Redis with latency metrics |
| `GET` | `/api/v1/health/deep` | Public | Deprecated alias for `/health/ready` (returns RFC 8594 `Deprecation` & `Sunset` headers) |
| `GET` | `/metrics` & `/api/v1/health/metrics` | Public | Prometheus scrape endpoint (`http_requests_total`, duration histograms, Node process metrics) |
| `GET` | `/admin/queues` | 👑 + MFA | Bull Board UI for monitoring `email-queue` and `webhook-queue` |

**Example Output (`GET /api/v1/health/live`)**:
```json
{
  "success": true,
  "status": "healthy",
  "timestamp": "2026-12-03T11:30:00.000Z",
  "uptime": 412,
  "pid": 14200,
  "environment": "development",
  "version": "1.0.0",
  "memory": { "rssMb": 98, "heapTotalMb": 64, "heapUsedMb": 49 }
}
```

**Example Output (`GET /api/v1/health/ready`)**:
```json
{
  "success": true,
  "status": "ready",
  "totalLatencyMs": 8,
  "checks": {
    "database": { "status": "up", "latencyMs": 4 },
    "redis": { "status": "up", "latencyMs": 3 }
  }
}
```

**Example Output (`GET /metrics`)**:
```text
# HELP http_requests_total Total number of HTTP requests
# TYPE http_requests_total counter
http_requests_total{method="GET",route="/api/v1/products",status_code="200"} 18
```

---

### 2. Authentication & Sessions (`/auth`)

> **Deep Dive Guide:** [How Authentication & Session Rotation work internally](LearnTopic/02-auth-sessions.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/auth/register` | Public | Register user account and send email verification token (refreshes unverified accounts if previous token expired) |
| `POST` | `/auth/login` | Public | Authenticate with email/password; returns `accessToken` + sets `refreshToken` httpOnly cookie (or `mfaRequired: true` + `mfaToken`) |
| `POST` | `/auth/refresh-token` | Cookie | Rotate refresh token and issue a fresh `accessToken` |
| `POST` | `/auth/forgot-password` | Public | Send password reset token email (10 min expiry) |
| `PATCH` | `/auth/reset-password/:token` | Public | Reset password using raw reset token |
| `GET` | `/auth/verify-email/:token` | Public | Confirm email address and activate verification status |
| `POST` | `/auth/resend-verification` | Public | Re-send a fresh email verification link for an unverified account (safe anti-enumeration response) |
| `GET` | `/auth/google` | Public | Redirect to Google OAuth 2.0 consent screen |
| `GET` | `/auth/google/callback` | Public | Handle Google OAuth callback and redirect with tokens |
| `POST` | `/auth/logout` | 🔒 | Revoke current refresh token and clear cookie |
| `GET` | `/auth/sessions` | 🔒 | List all active login sessions/devices for the current user |
| `DELETE` | `/auth/sessions/:sessionId` | 🔒 | Revoke a specific device session |
| `DELETE` | `/auth/sessions` | 🔒 | Revoke all active sessions (pass `?keepCurrent=true` to preserve current device) |

**Example Output (`POST /auth/register`)**:
```json
{ "success": true, "message": "Registration successful. Please check your email to verify your account." }
```

**Example Output (`POST /auth/login`)**:
```json
{
  "success": true,
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "data": {
    "user": { "_id": "665f...", "name": "Alice", "email": "alice@example.com", "role": "user", "isVerified": true },
    "session": { "id": "665f...", "deviceId": "dev-web-1", "deviceInfo": { "browser": "Chrome", "os": "Windows" } }
  }
}
```

**Example Output (`POST /auth/refresh-token`)**:
```json
{ "success": true, "accessToken": "eyJhbGciOiJIUzI1NiIs..." }
```

**Example Output (`POST /auth/forgot-password`, `PATCH /auth/reset-password/:token`, `GET /auth/verify-email/:token`, `POST /auth/resend-verification`, `POST /auth/logout`)**:
```json
{ "success": true, "message": "Operation completed successfully." }
```

**Example Output (`GET /auth/sessions`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "sessions": [
      { "_id": "665f...", "deviceId": "dev-web-1", "ip": "127.0.0.1", "lastActiveAt": "2026-12-03T11:20:00.000Z" }
    ]
  }
}
```

**Example Output (`DELETE /auth/sessions/:sessionId` & `DELETE /auth/sessions`)**:
```json
{ "success": true, "message": "Session revoked successfully." }
```

---

### 3. Multi-Factor Authentication (`/mfa`)

> **Deep Dive Guide:** [How Offline TOTP MFA & Backup Codes work internally](LearnTopic/03-mfa-totp.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/mfa/verify` | Public (`mfaToken`) | Complete step-2 of MFA login using a 6-digit `totpCode` or one-time `backupCode` |
| `GET` | `/mfa/status` | 🔒 | Check whether MFA is enabled and how many backup codes remain |
| `POST` | `/mfa/setup` | 🔒 | Generate TOTP secret + QR code data URL to scan in an authenticator app |
| `POST` | `/mfa/verify-setup` | 🔒 | Confirm first TOTP code to enable MFA and receive 10 one-time backup codes |
| `DELETE` | `/mfa/disable` | 🔒 | Disable MFA (requires password + valid TOTP/backup code) |
| `POST` | `/mfa/backup-codes` | 🔒 | Regenerate 10 fresh backup codes (requires valid TOTP) |

**Example Output (`GET /mfa/status`)**:
```json
{ "success": true, "message": "Success", "data": { "mfaEnabled": true, "backupCodesRemaining": 9 } }
```

**Example Output (`POST /mfa/setup`)**:
```json
{
  "success": true,
  "message": "Scan the QR code with your authenticator app, then verify with POST /mfa/verify-setup.",
  "data": { "qrCodeDataUrl": "data:image/png;base64,iVBORw0KGgo...", "manualEntryKey": "JBSWY3DPEHPK3PXP" }
}
```

**Example Output (`POST /mfa/verify-setup` & `POST /mfa/backup-codes`)**:
```json
{
  "success": true,
  "message": "MFA enabled successfully.",
  "data": { "backupCodes": ["A1B2-C3D4", "E5F6-G7H8"] }
}
```

**Example Output (`POST /mfa/verify`)**:
```json
{
  "success": true,
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "data": { "user": { "_id": "665f...", "email": "alice@example.com", "mfaEnabled": true } }
}
```

**Example Output (`DELETE /mfa/disable`)**:
```json
{ "success": true, "message": "MFA has been disabled." }
```

---

### 4. API Keys (`/api-keys`)

> **Deep Dive Guide:** [How Scoped Machine API Keys work internally](LearnTopic/04-api-keys.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/api-keys` | 🔒 | List all API keys created by the current user (prefixes only, never plaintext secrets) |
| `POST` | `/api-keys` | 🔒 | Create a scoped API key (`name`, `scopes`, `expiresInDays`) for machine-to-machine `X-API-Key` auth |
| `POST` | `/api-keys/:id/rotate` | 🔒 | Rotate an existing API key secret while preserving its ID/metadata |
| `DELETE` | `/api-keys/:id` | 🔒 | Revoke and deactivate an API key immediately |

**Example Output (`POST /api-keys` & `POST /api-keys/:id/rotate`)**:
```json
{
  "success": true,
  "message": "API key created. Save the secret now — it will not be shown again.",
  "data": {
    "apiKey": { "_id": "665f...", "name": "ERP Sync", "keyPrefix": "ek_live_9a2c", "scopes": ["orders:read"], "isActive": true },
    "rawKey": "ek_live_9a2c8f7d1234567890abcdef"
  }
}
```

**Example Output (`GET /api-keys`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": { "apiKeys": [{ "_id": "665f...", "name": "ERP Sync", "keyPrefix": "ek_live_9a2c", "isActive": true }] }
}
```

**Example Output (`DELETE /api-keys/:id`)**:
```json
{ "success": true, "message": "API key revoked." }
```

---

### 5. Users, Addresses & GDPR Privacy (`/users`)

> **Deep Dive Guide:** [How User Management & GDPR Export/Erasure work internally](LearnTopic/05-users-gdpr-privacy.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/users/me` | 🔒 | Fetch authenticated user's profile and saved addresses |
| `PATCH` | `/users/me` | 🔒 | Update `name`, `phone`, or upload `avatar` image |
| `PATCH` | `/users/me/password` | 🔒 | Change password (verifies `currentPassword`, revokes other sessions) |
| `DELETE` | `/users/me` | 🔒 | Self-deactivate account (`isActive: false`) |
| `GET` | `/users/me/export-data` | 🔒 | **GDPR Data Portability**: export profile, orders, returns, reviews, wishlist, wallet, loyalty, subscriptions, tickets |
| `POST` | `/users/me/erase` | 🔒 | **GDPR Right to Erasure**: anonymize user PII & order addresses, revoke tokens/API keys, delete ephemeral data |
| `POST` | `/users/me/addresses` | 🔒 | Add a shipping address (`Home` / `Office` / `Other`) |
| `PATCH` | `/users/me/addresses/:addressId` | 🔒 | Update an existing saved address |
| `DELETE` | `/users/me/addresses/:addressId` | 🔒 | Delete a saved address |
| `PATCH` | `/users/me/addresses/:addressId/default` | 🔒 | Set a saved address as the default shipping address |
| `GET` | `/users/me/notifications` | 🔒 | Alias to list user's notifications |
| `PATCH` | `/users/me/notifications/read-all` | 🔒 | Alias to mark all notifications as read |
| `GET` | `/users` | 👑 | List/search/filter all users (paginated) |
| `GET` | `/users/:id` | 👑 | Inspect a user profile plus total `orderCount` |
| `PATCH` | `/users/:id` | 👑 | Update a user's `role` or `isActive` status |
| `DELETE` | `/users/:id` | 👑 | Hard-delete a user and associated cart/wishlist/tokens |

**Example Output (`GET /users/me` & `PATCH /users/me`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "user": { "_id": "665f...", "name": "Alice", "email": "alice@example.com", "role": "user", "addresses": [] }
  }
}
```

**Example Output (`GET /users/me/export-data`)**:
```json
{
  "success": true,
  "message": "User data exported successfully.",
  "data": {
    "export": {
      "exportedAt": "2026-12-03T11:30:00.000Z",
      "profile": { "_id": "665f...", "name": "Alice", "email": "alice@example.com" },
      "orders": [], "returns": [], "reviews": [], "wishlist": { "products": [] },
      "wallet": { "balance": 120 }, "loyaltyAccount": { "pointsBalance": 500, "tier": "bronze" },
      "subscriptions": [], "notifications": [], "productAlerts": [], "supportTickets": []
    }
  }
}
```

**Example Output (`POST /users/me/erase`)**:
```json
{
  "success": true,
  "message": "Your account and personal data have been erased.",
  "data": { "anonymized": true, "anonymizedEmail": "deleted_665f...@anonymized.local" }
}
```

**Example Output (`POST/PATCH/DELETE /users/me/addresses*`)**:
```json
{
  "success": true,
  "message": "Address added.",
  "data": {
    "addresses": [{ "_id": "665f...", "street": "100 Main St", "city": "Austin", "state": "TX", "zip": "78701", "country": "US", "isDefault": true }]
  }
}
```

---

### 6. Products, Variants, Wholesale & Discovery (`/products`)

> **Deep Dive Guide:** [How Variants, $facet Search, Autocomplete & Recommendations work internally](LearnTopic/06-products-discovery.md)

Supports `?lang=es` (or `Accept-Language`) for localized `translations` and `?currency=EUR` (or `X-Currency`) for converted `displayPrice`.

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/products/featured` | Public | Get up to 10 featured published products (cached 1h) |
| `GET` | `/products/search/facets` | Public | Single-pass `$facet` search with category, brand, price range, rating bucket, and in-stock counts |
| `GET` | `/products/search/autocomplete` | Public | Fast prefix/tag search suggestions (`?q=...&limit=8`) |
| `GET` | `/products/recommendations/recently-viewed` | 🔒 | Get authenticated user's last 20 viewed products |
| `GET` | `/products` | Public | Filter, sort, paginate, and search published products (cached 5m) |
| `GET` | `/products/:id` | Public (optionalAuth) | Get product by ObjectId or slug + 3 recent reviews (also records user view history if logged in) |
| `GET` | `/products/:id/related` | Public | Up to 6 published products in the same category |
| `GET` | `/products/:id/frequently-bought-together` | Public | Co-purchased products aggregated from historical orders (same-category fallback) |
| `POST` | `/products` | 👑 / 🏪 | Create product (supports `variants`, `bulkPricing`, `translations`, up to 5 `images`) |
| `PATCH` | `/products/:id` | 👑 / 🏪 (owner) | Update product (emits `product.backInStock` and `product.priceDropped` alerts automatically) |
| `DELETE` | `/products/:id` | 👑 | Delete product, cloud images, and its reviews |

**Example Output (`GET /products/search/facets`)**:
```json
{
  "success": true,
  "message": "Success",
  "count": 1,
  "pagination": {
    "total": 1, "page": 1, "limit": 20, "totalPages": 1,
    "facets": {
      "categories": [{ "_id": "665f...", "name": "Coffee Gear", "slug": "coffee-gear", "count": 2 }],
      "brands": [{ "brand": "BrewPro", "count": 2 }, { "brand": "RoastLab", "count": 1 }],
      "priceRange": { "min": 24, "max": 250 },
      "inStockCount": 2,
      "ratings": { "4+": 2, "3+": 3, "2+": 3, "1+": 3 }
    }
  },
  "data": [{ "_id": "665f...", "name": "Artisan Espresso Grinder", "price": 250, "brand": "BrewPro", "stock": 15 }]
}
```

**Example Output (`GET /products/search/autocomplete?q=Art`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "suggestions": [
      { "_id": "665f...", "name": "Artisan Espresso Grinder", "slug": "artisan-espresso-grinder", "price": 250, "brand": "BrewPro" }
    ]
  }
}
```

**Example Output (`GET /products/:id?lang=es&currency=EUR`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "product": {
      "_id": "665f...",
      "name": "Altavoz de Estudio Inalámbrico",
      "locale": "es",
      "price": 100,
      "displayCurrency": "EUR",
      "currencySymbol": "€",
      "displayPrice": 90
    },
    "recentReviews": []
  }
}
```

**Example Output (`GET /products/:id/frequently-bought-together`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "products": [{ "_id": "665f...", "name": "Artisan Espresso Beans", "price": 24, "coOccurrences": 2 }]
  }
}
```

**Example Output (`GET /products/recommendations/recently-viewed`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "count": 1,
    "products": [{ "_id": "665f...", "name": "Artisan Espresso Beans", "price": 24, "viewedAt": "2026-12-03T11:00:00.000Z" }]
  }
}
```

---

### 7. Product Q&A (`/products/:productId/questions`)

> **Deep Dive Guide:** [How Product Q&A & Verified Buyer Badges work internally](LearnTopic/07-product-qa.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/products/:productId/questions` | Public | List Q&A threads for a product (sorted by `helpfulCount` then newest) |
| `POST` | `/products/:productId/questions` | 🔒 | Post a customer question (notifies the product seller) |
| `POST` | `/products/:productId/questions/:questionId/answers` | 🔒 | Post an answer (auto-tags `isSellerAnswer` and `isVerifiedBuyer`, notifies asker) |
| `POST` | `/products/:productId/questions/:questionId/helpful` | 🔒 | Toggle helpful vote on a question |
| `DELETE` | `/products/:productId/questions/:questionId` | 🔒 (author / 👑) | Delete a question |

**Example Output (`POST /products/:productId/questions/:questionId/answers`)**:
```json
{
  "success": true,
  "message": "Answer added successfully.",
  "data": {
    "question": {
      "_id": "665f...",
      "question": "Does this grinder support Turkish fine settings?",
      "answers": [
        { "answer": "Yes, stepless micro-adjustment.", "isSellerAnswer": true, "isVerifiedBuyer": false }
      ]
    }
  }
}
```

**Example Output (`POST /products/:productId/questions/:questionId/helpful`)**:
```json
{ "success": true, "message": "Success", "data": { "helpfulCount": 1, "voted": true } }
```

---

### 8. Reviews (`/reviews` & `/products/:productId/reviews`)

> **Deep Dive Guide:** [How Reviews & Automatic Rating Recalculation work internally](LearnTopic/08-reviews.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/products/:productId/reviews` or `/reviews` | Public | List reviews for a product (or all reviews) |
| `POST` | `/products/:productId/reviews` | 🔒 | Submit a star rating + comment (optional up to 3 images); recalculates product average rating |
| `PATCH` | `/reviews/:id` | 🔒 (author) | Edit own review |
| `DELETE` | `/reviews/:id` | 🔒 (author / 👑) | Delete review and recalculate product average rating |
| `POST` | `/reviews/:id/like` | 🔒 | Toggle helpful/like on a review |

**Example Output (`POST /products/:productId/reviews`)**:
```json
{
  "success": true,
  "message": "Review submitted.",
  "data": {
    "review": { "_id": "665f...", "rating": 5, "title": "Super crisp", "comment": "Works great!", "isVerifiedPurchase": true }
  }
}
```

---

### 9. Categories (`/categories`)

> **Deep Dive Guide:** [How Category Trees, Redis Cache & Localization work internally](LearnTopic/09-categories.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/categories` | Public | List active categories (supports `?format=tree` and `?lang=es` localization, cached 1h) |
| `GET` | `/categories/:id` | Public | Get category by ObjectId or slug + published `productCount` |
| `POST` | `/categories` | 👑 | Create category (optional `parent`, `translations`, `image`) |
| `PATCH` | `/categories/:id` | 👑 | Update category |
| `DELETE` | `/categories/:id` | 👑 | Delete category |

**Example Output (`GET /categories?lang=es`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": { "categories": [{ "_id": "665f...", "name": "Estudio de Audio", "slug": "audio-studio", "locale": "es" }] }
}
```

---

### 10. Shopping Cart (`/cart`)

> **Deep Dive Guide:** [How Live Cart Price Sync & Stock Capping work internally](LearnTopic/10-shopping-cart.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/cart` | 🔒 | Fetch current cart synced with live prices + `totalItems` & `totalAmount` |
| `DELETE` | `/cart` | 🔒 | Empty the cart |
| `POST` | `/cart/items` | 🔒 | Add product to cart (updates `lastActivityAt` for abandoned cart tracking) |
| `PATCH` | `/cart/items/:itemId` | 🔒 | Set item quantity (`0` removes item) |
| `DELETE` | `/cart/items/:itemId` | 🔒 | Remove an item from the cart |
| `POST` | `/cart/coupon` | 🔒 | Validate and attach a coupon code to the cart |
| `DELETE` | `/cart/coupon` | 🔒 | Detach applied coupon from the cart |

**Example Output (`POST /cart/items` & `GET /cart`)**:
```json
{
  "success": true,
  "message": "Item added to cart.",
  "data": {
    "cart": { "_id": "665f...", "items": [{ "product": "665f...", "quantity": 2, "price": 49.99 }], "coupon": null },
    "totalItems": 2,
    "totalAmount": 99.98
  }
}
```

---

### 11. Wishlist (`/wishlist`)

> **Deep Dive Guide:** [How Wishlist Sets & Move-to-Cart work internally](LearnTopic/11-wishlist.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/wishlist` | 🔒 | Fetch saved published products |
| `POST` | `/wishlist` | 🔒 | Add product (`{ productId }`) to wishlist (max 100 items) |
| `DELETE` | `/wishlist/:productId` | 🔒 | Remove product from wishlist |
| `POST` | `/wishlist/:productId/move-to-cart` | 🔒 | Atomically move an in-stock wishlist item into the shopping cart |

**Example Output (`GET /wishlist`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": { "wishlist": { "_id": "665f...", "products": [{ "_id": "665f...", "name": "Studio Headphones", "price": 100 }] }, "count": 1 }
}
```

---

### 12. Orders, Shipping Quotes, Reservations & Invoices (`/orders`)

> **Deep Dive Guide:** [How Idempotency, 15m Stock Reservations & PDF Invoices work internally](LearnTopic/12-orders-reservations-invoices.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/orders/shipping-quote` | 🔒 | Preview `itemsPrice`, `shippingPrice` (standard/express/overnight + domestic/intl), regional `taxPrice`, flash sale/bulk tier pricing, coupon/gift card discounts, and `displayTotals` (`?currency=EUR`) |
| `POST` | `/orders/reserve-stock` | 🔒 | Atomically hold product/variant inventory for 15 min (`ttlMinutes` configurable) during checkout |
| `DELETE` | `/orders/reserve-stock/:reservationId` | 🔒 | Release an active stock hold and restore available stock |
| `POST` | `/orders` | 🔒 | Create order (supports `Idempotency-Key` header, `reservationId`, `paymentMethod: card \| cod \| wallet`, `shippingMethod`, `couponCode`, `giftCardCode`, wholesale `bulkPricing`, flash sales, regional tax, and automatic `SubOrder` splitting) |
| `GET` | `/orders/my-orders` | 🔒 | List authenticated buyer's orders (paginated) |
| `GET` | `/orders/:id` | 🔒 | Fetch order details + vendor `subOrders` |
| `GET` | `/orders/:id/invoice` | 🔒 | Download invoice (`?format=pdf` binary PDF-1.4, `?format=html`, or `?format=json`) |
| `PATCH` | `/orders/:id/cancel` | 🔒 | Cancel pending/processing order, restore stock, reverse pending `SubOrder`s, and auto-refund Wallet/Stripe |
| `GET` | `/orders/admin/all` | 👑 | List all orders with aggregated revenue/status stats |
| `PATCH` | `/orders/admin/:id/status` | 👑 | Advance order state machine (`pending → processing → shipped → delivered`); awards loyalty points on paid delivery |
| `PATCH` | `/orders/admin/:id/tracking` | 👑 | Assign carrier tracking number and optionally auto-ship |
| `POST` | `/orders/admin/:id/tracking-events` | 👑 | Append carrier scan checkpoint (`status`, `location`, `description`) to `trackingEvents` |

**Example Output (`POST /orders/shipping-quote?currency=EUR`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "itemsPrice": 100,
    "shippingPrice": 10,
    "taxPrice": 8.25,
    "discountAmount": 0,
    "taxDetails": { "ruleName": "California Sales Tax", "rate": 0.0825 },
    "giftCardApplied": 0,
    "totalPrice": 118.25,
    "shippingMethod": "standard",
    "estimatedDays": { "min": 5, "max": 7 },
    "displayTotals": { "currency": "EUR", "symbol": "€", "exchangeRate": 0.9, "totalPrice": 106.43 }
  }
}
```

**Example Output (`POST /orders/reserve-stock`)**:
```json
{
  "success": true,
  "message": "Stock reserved for checkout.",
  "data": {
    "reservation": { "_id": "665f...", "status": "active", "items": [{ "product": "665f...", "quantity": 2 }], "expiresAt": "2026-12-03T11:45:00.000Z" }
  }
}
```

**Example Output (`POST /orders`)**:
```json
{
  "success": true,
  "message": "Order placed successfully.",
  "data": {
    "order": {
      "_id": "665f...",
      "orderNumber": "ORD-20261203-A1B2",
      "orderStatus": "processing",
      "paymentMethod": "wallet",
      "paymentStatus": "paid",
      "isPaid": true,
      "itemsPrice": 100,
      "shippingPrice": 10,
      "taxPrice": 10,
      "totalPrice": 120,
      "trackingEvents": [{ "status": "order_placed", "description": "Order received and confirmed." }]
    },
    "subOrders": [{ "_id": "665f...", "subOrderNumber": "SUB-...", "seller": "665f...", "sellerNetAmount": 90 }]
  }
}
```

**Example Output (`GET /orders/:id/invoice?format=json`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "invoice": {
      "invoiceNumber": "INV-ORD-20261203-A1B2",
      "orderNumber": "ORD-20261203-A1B2",
      "totals": { "itemsPrice": 100, "shippingPrice": 10, "taxPrice": 10, "discountAmount": 0, "totalPrice": 120 }
    }
  }
}
```
*(When `?format=pdf` or omitted, returns `Content-Type: application/pdf` binary `%PDF-1.4...`)*

---

### 13. Payments & Stripe Webhooks (`/payments`)

> **Deep Dive Guide:** [How PaymentIntents & Raw-Body Stripe Webhooks work internally](LearnTopic/13-payments-stripe-webhooks.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/payments/create-intent` | 🔒 | Create Stripe PaymentIntent for an unpaid order (supports `Idempotency-Key`, amount always read from DB) |
| `POST` | `/payments/webhook` | Stripe Sig | Handle `payment_intent.succeeded` (orders & wallet top-ups), `payment_intent.payment_failed`, and `charge.refunded` |
| `POST` | `/payments/refund/:orderId` | 👑 | Issue full or partial Stripe refund for a paid order |

**Example Output (`POST /payments/create-intent`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": { "clientSecret": "pi_3Px..._secret_...", "paymentIntentId": "pi_3Px...", "orderId": "665f..." }
}
```

**Example Output (`POST /payments/webhook`)**:
```json
{ "received": true }
```

---

### 14. Returns & Refunds RMA (`/returns`)

> **Deep Dive Guide:** [How RMA Approvals, Restocking & Refunds work internally](LearnTopic/14-returns-rma.md)

*(Customers submit return requests via `POST /api/v1/orders/:orderId/returns`.)*

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/orders/:orderId/returns` | 🔒 | Request RMA return for one or more items of a delivered/shipped order |
| `GET` | `/returns` | 🔒 (own) / 👑 (all) | List return requests (filterable by `?status=&orderId=`) |
| `GET` | `/returns/:id` | 🔒 (owner) / 👑 | Inspect RMA return detail |
| `PATCH` | `/returns/:id/status` | 👑 | Update RMA status (`approved`, `rejected`, `items_received`, `cancelled`) |
| `POST` | `/returns/:id/refund` | 👑 | Process refund (via Stripe or store credit `{ refundTo: "wallet" }`), restore stock, and claw back loyalty points |

**Example Output (`POST /returns/:id/refund`)**:
```json
{
  "success": true,
  "message": "Refund processed and stock restored successfully.",
  "data": {
    "return": { "_id": "665f...", "returnNumber": "RET-...", "status": "refunded", "refundAmount": 100, "refundDestination": "wallet" },
    "stripeRefund": null,
    "walletTransaction": { "_id": "665f...", "type": "credit", "amount": 100, "balanceAfter": 400, "source": "return_refund" }
  }
}
```

---

### 15. Notifications & Preferences (`/notifications`)

> **Deep Dive Guide:** [How Notification Preferences & Socket.IO Delivery work internally](LearnTopic/15-notifications.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/notifications` | 🔒 | List paginated notifications (`?unreadOnly=true&type=order`) + `unreadCount` |
| `GET` | `/notifications/unread-count` | 🔒 | Lightweight unread badge count |
| `PATCH` | `/notifications/read-all` | 🔒 | Mark all unread notifications as read |
| `PATCH` | `/notifications/:id/read` | 🔒 | Mark a single notification as read |
| `DELETE` | `/notifications/:id` | 🔒 | Dismiss/delete a single notification |
| `DELETE` | `/notifications` | 🔒 | Clear all read notifications |
| `GET` | `/notifications/preferences` | 🔒 | Get user's channel/category opt-in flags |
| `PATCH` | `/notifications/preferences` | 🔒 | Update `inApp`, `email`, `orderUpdates`, `promotions`, `stockAlerts` |

**Example Output (`GET /notifications`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "notifications": [{ "_id": "665f...", "type": "order", "title": "Order Shipped", "message": "On the way.", "isRead": false }],
    "unreadCount": 1, "total": 1, "page": 1, "totalPages": 1
  }
}
```

**Example Output (`GET/PATCH /notifications/preferences`)**:
```json
{
  "success": true,
  "message": "Notification preferences updated.",
  "data": {
    "preferences": { "inApp": true, "email": true, "orderUpdates": true, "promotions": false, "stockAlerts": true }
  }
}
```

---

### 16. Store Credit / Wallet (`/wallet`)

> **Deep Dive Guide:** [How Atomic Wallet Balances & Ledgers work internally](LearnTopic/16-wallet-store-credit.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/wallet` | 🔒 | Get (or lazily initialize) authenticated user's wallet balance |
| `GET` | `/wallet/transactions` | 🔒 | Paginated immutable ledger (`?type=credit\|debit&source=...`) |
| `POST` | `/wallet/topup` | 🔒 | Create Stripe PaymentIntent (`purpose: wallet_topup`, supports `Idempotency-Key`) credited via webhook |
| `GET` | `/wallet/admin/:userId` | 👑 | Inspect a user's wallet and recent 20 transactions |
| `POST` | `/wallet/admin/:userId/adjust` | 👑 | Manually credit or debit a user's wallet with audit logging |
| `PATCH` | `/wallet/admin/:userId/freeze` | 👑 | Freeze or unfreeze a user's wallet (`{ isFrozen: true \| false }`) |

**Example Output (`GET /wallet`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": { "wallet": { "_id": "665f...", "user": "665f...", "balance": 125.5, "currency": "usd", "isFrozen": false } }
}
```

**Example Output (`GET /wallet/transactions`)**:
```json
{
  "success": true,
  "message": "Success",
  "count": 1,
  "pagination": { "total": 1, "page": 1, "limit": 20, "totalPages": 1 },
  "data": [{ "_id": "665f...", "type": "credit", "amount": 100, "balanceAfter": 100, "source": "admin_adjustment", "description": "Promotional store credit" }]
}
```

---

### 17. Back-in-Stock & Price-Drop Alerts (`/alerts`)

> **Deep Dive Guide:** [How Event-Driven Stock & Price Alerts work internally](LearnTopic/17-stock-price-alerts.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/alerts` | 🔒 | List active product/variant alert subscriptions |
| `POST` | `/alerts` | 🔒 | Subscribe to `back_in_stock` (when stock=0) or `price_drop` (with optional `targetPrice` threshold) |
| `DELETE` | `/alerts/:id` | 🔒 | Remove an alert subscription |

**Example Output (`POST /alerts`)**:
```json
{
  "success": true,
  "message": "Product alert subscription saved.",
  "data": {
    "alert": { "_id": "665f...", "product": "665f...", "alertType": "price_drop", "targetPrice": 150, "priceAtSubscribe": 200, "isActive": true }
  }
}
```

---

### 18. Multi-Vendor Marketplace (`/sellers`)

> **Deep Dive Guide:** [How SubOrder Splitting, Commissions & Seller Payouts work internally](LearnTopic/18-multi-vendor-marketplace.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/sellers` | Public | List approved vendor storefronts (searchable via `?search=`) |
| `GET` | `/sellers/:idOrSlug` | Public | Get approved storefront details and up to 20 published products |
| `POST` | `/sellers/apply` | 🔒 | Apply to open a vendor storefront (creates `pending` profile) |
| `GET` | `/sellers/me/profile` | 🔒 | Get own seller profile, commission rate, and payout balance |
| `PATCH` | `/sellers/me/profile` | 🔒 | Update storefront name, description, support contacts, or `stripeAccountId` |
| `GET` | `/sellers/me/orders` | 🔒 🏪 | List fulfillment `SubOrder`s assigned to the seller |
| `GET` | `/sellers/me/orders/:subOrderId` | 🔒 🏪 | View a single `SubOrder` |
| `PATCH` | `/sellers/me/orders/:subOrderId/status` | 🔒 🏪 | Update `SubOrder` status/tracking; delivering a paid sub-order credits `payoutBalance` and syncs parent `Order` |
| `GET` | `/sellers/me/payouts` | 🔒 🏪 | View payout history and available `payoutBalance` |
| `POST` | `/sellers/me/payouts` | 🔒 🏪 | Request payout (`stripe_connect`, `bank_transfer`, or `wallet`) with atomic balance debit |
| `GET` | `/sellers/me/analytics` | 🔒 🏪 | Seller-scoped revenue, commissions, net earnings, top products, and low-stock items |
| `GET` | `/sellers/admin/all` | 👑 | List all seller applications (`?status=pending`) |
| `PATCH` | `/sellers/admin/:id/verify` | 👑 | Approve/reject/suspend seller; approving promotes `user` → `seller` and sets `commissionRate` |
| `GET` | `/sellers/admin/payouts` | 👑 | List all seller payout requests |
| `PATCH` | `/sellers/admin/payouts/:payoutId` | 👑 | Approve (`stripe_connect` transfer / `wallet` deposit) or reject (restores `payoutBalance`) |

**Example Output (`GET /sellers/me/analytics`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "analytics": {
      "summary": { "grossRevenue": 200, "totalCommission": 30, "netEarnings": 170, "totalSubOrders": 1, "availableBalance": 170, "totalPaidOut": 0 },
      "ordersByStatus": { "delivered": 1 },
      "topProducts": [{ "name": "Alpha Keycap Set", "sold": 2, "price": 100 }],
      "lowStockProducts": [{ "name": "Alpha Keycap Set", "stock": 3 }]
    }
  }
}
```

---

### 19. Coupons (`/coupons`)

> **Deep Dive Guide:** [How Coupon Rules & Usage Limits work internally](LearnTopic/19-coupons.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/coupons/validate` | 🔒 | Check coupon validity and preview discount for an `orderAmount` |
| `GET` | `/coupons/stats` | 👑 | Aggregate coupon usage & discount analytics |
| `GET` | `/coupons` | 👑 | List all coupons |
| `POST` | `/coupons` | 👑 | Create percentage or fixed-amount coupon with limits and date bounds |
| `GET` / `PATCH` / `DELETE` | `/coupons/:id` | 👑 | Inspect, update, or delete a coupon |

**Example Output (`POST /coupons/validate`)**:
```json
{
  "success": true,
  "message": "Coupon is valid.",
  "data": { "valid": true, "code": "SAVE20", "discountAmount": 20 }
}
```

---

### 20. Gift Cards (`/gift-cards`)

> **Deep Dive Guide:** [How Atomic Gift Card Redemptions & Partial Checkout work internally](LearnTopic/20-gift-cards.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/gift-cards/my` | 🔒 | List gift cards purchased by, addressed to, or redeemed by the user |
| `GET` | `/gift-cards/balance/:code` | 🔒 | Check remaining balance and expiry of a gift card code |
| `POST` | `/gift-cards/purchase` | 🔒 | Purchase a gift card ($5–$1000) using wallet balance |
| `POST` | `/gift-cards/redeem-to-wallet` | 🔒 | Atomically drain gift card balance into the user's store credit wallet |
| `GET` / `POST` | `/gift-cards/admin` | 👑 | List all gift cards or issue promotional gift cards |
| `PATCH` | `/gift-cards/admin/:id/deactivate` | 👑 | Deactivate a gift card |

**Example Output (`POST /gift-cards/purchase` & `GET /gift-cards/balance/:code`)**:
```json
{
  "success": true,
  "message": "Gift card purchased successfully.",
  "data": { "giftCard": { "_id": "665f...", "code": "GC-66C9-8CBD-EE20", "initialBalance": 50, "balance": 50, "isActive": true } }
}
```

---

### 21. Loyalty Rewards (`/loyalty`)

> **Deep Dive Guide:** [How Loyalty Earning, Tiers & Clawbacks work internally](LearnTopic/21-loyalty-rewards.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/loyalty` | 🔒 | Get user's points balance, lifetime points, tier (`bronze`/`silver`/`gold`/`platinum`), and earn/redeem rates |
| `GET` | `/loyalty/transactions` | 🔒 | Paginated loyalty points history (`earn`, `redeem`, `adjust`, `clawback`) |
| `POST` | `/loyalty/redeem` | 🔒 | Convert points (100 pts = $1.00) directly into Wallet store credit |
| `POST` | `/loyalty/admin/:userId/award` | 👑 | Award bonus loyalty points to a customer |

**Example Output (`GET /loyalty`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "account": { "_id": "665f...", "pointsBalance": 1000, "lifetimePoints": 1000, "tier": "silver" },
    "rates": { "pointsPerDollarEarned": 1, "pointsPerDollarRedeem": 100 }
  }
}
```

---

### 22. Flash Sales (`/flash-sales`)

> **Deep Dive Guide:** [How Flash Sale Windows & Atomic Quotas work internally](LearnTopic/22-flash-sales.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/flash-sales/active` | Public | List currently running flash sales with sale prices and remaining quota (cached 60s) |
| `GET` / `POST` | `/flash-sales` | 👑 | List all flash sales or schedule a new flash sale with per-user & total quotas |
| `PATCH` / `DELETE` | `/flash-sales/:id` | 👑 | Update or delete a flash sale |

**Example Output (`GET /flash-sales/active`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "count": 1,
    "flashSales": [{ "_id": "665f...", "title": "Weekend Mic Drop", "items": [{ "product": { "name": "Dynamic Vocal Mic" }, "salePrice": 99, "maxQuantityPerUser": 2, "totalQuota": 3, "soldCount": 0 }] }]
  }
}
```

---

### 23. Product Bundles (`/bundles`)

> **Deep Dive Guide:** [How Bundle Savings & Component Stock Checks work internally](LearnTopic/23-product-bundles.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/bundles` | Public | List published product bundles with computed `regularTotal`, `savingsAmount`, and `savingsPercent` |
| `GET` | `/bundles/:idOrSlug` | Public | Get a single bundle by ObjectId or slug |
| `POST` | `/bundles/:id/add-to-cart` | 🔒 | Validate stock for all bundle items and add them to the user's cart |
| `POST` / `PATCH` / `DELETE` | `/bundles` & `/bundles/:id` | 👑 / 🏪 | Create, update, or delete a product bundle |

**Example Output (`POST /bundles`)**:
```json
{
  "success": true,
  "message": "Product bundle created.",
  "data": {
    "bundle": { "_id": "665f...", "name": "Podcast Starter Bundle", "slug": "podcast-starter-bundle", "bundlePrice": 160, "regularTotal": 200, "savingsAmount": 40, "savingsPercent": 20 }
  }
}
```

---

### 24. Auto-Reorder Subscriptions (`/subscriptions`)

> **Deep Dive Guide:** [How Cron Renewals & Failure Circuit-Breakers work internally](LearnTopic/24-subscriptions.md)

*(Gated by dynamic feature flag `subscriptions` on creation and immediate execution.)*

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/subscriptions` | 🔒 | List user's auto-reorder subscriptions (`weekly`, `biweekly`, `monthly`) |
| `POST` | `/subscriptions` | 🔒 | Create a recurring auto-reorder subscription (`wallet` or `cod`) |
| `PATCH` | `/subscriptions/:id` | 🔒 | Pause, resume, or update interval/address/payment method |
| `POST` | `/subscriptions/:id/run-now` | 🔒 | Trigger an immediate renewal order |
| `DELETE` | `/subscriptions/:id` | 🔒 | Cancel a subscription |

**Example Output (`POST /subscriptions/:id/run-now`)**:
```json
{
  "success": true,
  "message": "Subscription renewal order placed.",
  "data": {
    "order": { "_id": "665f...", "orderNumber": "ORD-...", "isPaid": true, "totalPrice": 43 },
    "subscription": { "_id": "665f...", "interval": "weekly", "runCount": 1, "status": "active" }
  }
}
```

---

### 25. Bulk CSV/JSON Import & Export (`/bulk`)

> **Deep Dive Guide:** [How RFC-4180 CSV Parsing & SKU Upsert Import work internally](LearnTopic/25-bulk-import-export.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/bulk/products/import` | 👑 / 🏪 | Bulk import/upsert products via CSV/JSON file upload (`file`) or body (`csv` string / `products` array, up to 500 rows) |
| `GET` | `/bulk/products/export` | 👑 / 🏪 | Export catalog (`?format=csv` or `?format=json`; sellers see only their own products) |
| `GET` | `/bulk/orders/export` | 👑 / 🏪 | Export orders (admin) or sub-orders (seller) as CSV or JSON |

**Example Output (`POST /bulk/products/import`)**:
```json
{
  "success": true,
  "message": "Bulk product import completed.",
  "data": {
    "totalRows": 3, "importedCount": 1, "updatedCount": 1, "failedCount": 1,
    "errors": [{ "row": 3, "sku": "BAD-001", "error": "Description must be at least 20 characters." }]
  }
}
```

---

### 26. Feature Flags (`/feature-flags`)

> **Deep Dive Guide:** [How Percentage Rollouts & requireFeature Guards work internally](LearnTopic/26-feature-flags.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/feature-flags` | Public (optionalAuth) | List evaluated feature flags for the caller (`?raw=true` for full admin rules) |
| `GET` | `/feature-flags/:key` | Public (optionalAuth) | Evaluate a single feature flag (`enabled: true \| false`) |
| `PUT` | `/feature-flags/:key` | 👑 | Create or update flag (`enabled`, `rolloutPercentage` 0–100, `allowedRoles`) |
| `DELETE` | `/feature-flags/:key` | 👑 | Delete a feature flag override |

**Example Output (`PUT /feature-flags/:key`)**:
```json
{
  "success": true,
  "message": "Feature flag \"subscriptions\" saved.",
  "data": { "flag": { "key": "subscriptions", "name": "Auto-Reorder Subscriptions", "enabled": false, "rolloutPercentage": 100 } }
}
```

---

### 27. Multi-Currency (`/currencies`)

> **Deep Dive Guide:** [How Layered Free FX API Sync & Overrides work internally](LearnTopic/27-multi-currency.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/currencies` | Public | List supported currencies and live/cached USD-based exchange rates |
| `GET` | `/currencies/convert` | Public | Convert an amount (`?amount=100&from=USD&to=EUR`) |
| `POST` | `/currencies/admin/sync` | 👑 | Sync live rates from free exchange API (`open.er-api.com` / `frankfurter.app` fallback) into MongoDB |
| `PUT` | `/currencies/admin/:code` | 👑 | Create or manually override an exchange rate (`rate`, `symbol`, `name`) |

**Example Output (`GET /currencies/convert?amount=100&from=USD&to=EUR`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": { "conversion": { "amount": 100, "from": "USD", "to": "EUR", "rate": 0.9, "convertedAmount": 90, "symbol": "€" } }
}
```

---

### 28. Regional Tax Rules (`/tax-rules`)

> **Deep Dive Guide:** [How State -> Country -> Default Tax Precedence works internally](LearnTopic/28-regional-tax-rules.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/tax-rules/preview` | Public | Preview resolved tax rule and `taxAmount` for `{ itemsPrice, shippingAddress }` |
| `GET` | `/tax-rules` | 👑 | List all regional country/state tax rules |
| `POST` | `/tax-rules` | 👑 | Create or upsert a regional tax rule (`country`, optional `state`, `name`, `rate`) |
| `PATCH` / `DELETE` | `/tax-rules/:id` | 👑 | Update or delete a regional tax rule |

**Example Output (`POST /tax-rules/preview`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": { "tax": { "rate": 0.0825, "ruleName": "California Sales Tax", "source": "state_rule", "taxAmount": 8.25 } }
}
```

---

### 29. Support Tickets & Disputes (`/tickets`)

> **Deep Dive Guide:** [How Ticket Threads & Status Transitions work internally](LearnTopic/29-support-tickets.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/tickets` | 🔒 | Open a support ticket or order dispute (`orderId`, `category`, `priority`, `subject`, `message`) |
| `GET` | `/tickets` | 🔒 (own) / 👑 (all) | List support tickets (`?status=&priority=&category=`) |
| `GET` | `/tickets/:id` | 🔒 (owner) / 👑 | View full ticket details and message history |
| `POST` | `/tickets/:id/messages` | 🔒 (owner) / 👑 | Append a reply message (flips status & notifies customer on admin reply) |
| `PATCH` | `/tickets/:id/status` | 🔒 (close own) / 👑 | Update status (`open`, `in_progress`, `waiting_customer`, `resolved`, `closed`), assign agent, or add `resolutionNote` |

**Example Output (`POST /tickets`)**:
```json
{
  "success": true,
  "message": "Support ticket opened.",
  "data": {
    "ticket": {
      "_id": "665f...", "ticketNumber": "TKT-...", "category": "shipping", "priority": "high",
      "status": "open", "subject": "Package arrived damaged", "messages": [{ "senderRole": "user", "message": "Outer box crushed." }]
    }
  }
}
```

---

### 30. Outbound Webhooks (`/webhooks`)

> **Deep Dive Guide:** [How HMAC-SHA256 Signing & BullMQ Webhook Retries work internally](LearnTopic/30-outbound-webhooks.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `POST` | `/webhooks` | 🔒 | Register an outbound webhook endpoint and receive its HMAC-SHA256 signing `secret` |
| `GET` | `/webhooks` | 🔒 | List user's webhook subscriptions (`?all=true` for admin) |
| `GET` / `PATCH` / `DELETE` | `/webhooks/:id` | 🔒 (owner) / 👑 | Inspect, update events/active status, or delete a webhook subscription |
| `POST` | `/webhooks/:id/test` | 🔒 (owner) / 👑 | Dispatch a signed test event (`webhook.test`) to verify endpoint integration |

**Example Output (`POST /webhooks`)**:
```json
{
  "success": true,
  "message": "Webhook subscription created successfully",
  "data": {
    "_id": "665f...", "url": "https://example.com/webhook", "events": ["order.created", "order.paid"],
    "secret": "9f8e7d6c...", "isActive": true
  }
}
```

---

### 31. Audit Logs (`/audit-logs`)

> **Deep Dive Guide:** [How Non-Blocking Audit Capture & Secret Redaction work internally](LearnTopic/31-audit-logs.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/audit-logs` | 👑 | Query immutable security/admin audit trail (`?action=&userId=&statusCode=&from=&to=`) |
| `GET` | `/audit-logs/:id` | 👑 | Inspect a single audit log entry |

**Example Output (`GET /audit-logs`)**:
```json
{
  "success": true,
  "message": "Audit logs retrieved",
  "count": 1,
  "pagination": { "total": 1, "page": 1, "limit": 20, "totalPages": 1 },
  "data": [{ "_id": "665f...", "action": "ADMIN_DELETE_USER", "method": "DELETE", "path": "/api/v1/users/...", "statusCode": 200 }]
}
```

---

### 32. Analytics, Funnel & Cohorts (`/analytics`)

> **Deep Dive Guide:** [How $facet KPIs, Funnels & Cohort Retention work internally](LearnTopic/32-analytics-funnel-cohorts.md)

| Method | Endpoint | Access | Use |
|--------|----------|--------|-----|
| `GET` | `/analytics/dashboard` | 👑 | Overall KPI summary: revenue, orders, users, low-stock count, top product (cached 5m) |
| `GET` | `/analytics/revenue` | 👑 | Time-series revenue chart (`?period=daily\|weekly\|monthly&from=&to=`) |
| `GET` | `/analytics/top-products` | 👑 | Top-selling products by units sold (`?limit=10`) |
| `GET` | `/analytics/top-categories` | 👑 | Top 10 categories by paid revenue |
| `GET` | `/analytics/user-growth` | 👑 | Registration & active-user growth stats |
| `GET` | `/analytics/funnel` | 👑 | Conversion funnel: AOV, `paidConversionRate`, `deliveryCompletionRate`, `returnRate`, `repeatBuyerRate` |
| `GET` | `/analytics/cohorts` | 👑 | Monthly user acquisition cohorts (`YYYY-MM`) with buyer & repeat-buyer counts and spend |

**Example Output (`GET /analytics/funnel`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "funnel": {
      "totalUsers": 120, "usersWithCarts": 18, "totalOrders": 45, "paidOrders": 40,
      "deliveredOrders": 36, "returnedOrders": 2, "totalBuyers": 25, "repeatBuyers": 10,
      "averageOrderValue": 142.5, "paidConversionRate": 88.89,
      "deliveryCompletionRate": 90, "returnRate": 4.44, "repeatBuyerRate": 40
    }
  }
}
```

**Example Output (`GET /analytics/cohorts`)**:
```json
{
  "success": true,
  "message": "Success",
  "data": {
    "cohorts": [{ "cohortMonth": "2026-12", "users": 40, "buyers": 12, "repeatBuyers": 4, "totalOrders": 18, "totalSpend": 2560 }]
  }
}
```

---

## 🗄 Database Models

| Model | Purpose |
|-------|---------|
| `User`, `RefreshToken`, `ApiKey`, `AuditLog` | Accounts, MFA/OAuth, GDPR anonymization, session tracking, machine keys, audit logs |
| `Product`, `Category`, `Review`, `ProductQuestion`, `ProductBundle` | Catalog, variants, wholesale `bulkPricing`, i18n `translations`, Q&A, bundles |
| `Cart`, `Wishlist`, `RecentlyViewed`, `ProductAlert` | Persistent cart + recovery timestamps, saved items, view history, stock/price alerts |
| `Order`, `StockReservation`, `Return`, `IdempotencyKey` | Orders, 15-min stock holds, RMA returns, durable idempotency store |
| `Wallet`, `WalletTransaction`, `GiftCard`, `LoyaltyAccount`, `LoyaltyTransaction`, `Coupon`, `FlashSale`, `Subscription` | Store credit, gift cards, loyalty tiers/points, promos, recurring renewals |
| `SellerProfile`, `SubOrder`, `SellerPayout` | Multi-vendor storefronts, order splitting, commissions, payouts |
| `Notification`, `SupportTicket`, `WebhookSubscription`, `FeatureFlag`, `ExchangeRate`, `TaxRule` | Notifications, support disputes, webhooks, feature flags, currency rates, regional taxes |

---

## 📡 Real-time (WebSockets)

Socket.IO shares the HTTP server and authenticates connections via JWT (`socket.handshake.auth.token`):
- **Notifications (`notification.socket.js`)**: `notification:new` and `notification:count` pushed to personal rooms (`userId`).
- **Order Support Chat (`chat.socket.js`)**: Room `chat:{orderId}` supporting `chat:join`, `chat:message`, `chat:typing`, `chat:leave`, and `chat:history`.

---

## ⏰ Background Jobs

| Job | Schedule | Purpose |
|-----|----------|---------|
| `cleanup.job.js` | Daily / 6h / 5m | Purge expired refresh tokens, old read notifications, 24h unpaid card orders, and 15m expired `StockReservation`s |
| `inventory.job.js` | Daily 09:00 UTC | Low-stock admin alerts and optional out-of-stock auto-unpublish |
| `analytics.job.js` | Hourly | Pre-compute dashboard stats into Redis |
| `abandonedCart.job.js` | Every 30 min | Send in-app + email reminders for idle non-empty carts |
| `subscription.job.js` | Hourly | Execute due `Subscription` auto-reorder renewals |
| `email.job.js` & `webhook.job.js` | Continuous (BullMQ) | Reliable async email and HMAC-signed webhook delivery with retries |

---

## 🛡 Middleware Pipeline

`helmet` → `express-mongo-sanitize` → `xss-clean` → `hpp` → `compression` → `cors` → raw/2MB parsers (`/payments/webhook`, `/bulk`) → `express.json` (`10kb`) → `cookieParser` → `requestId` → `metrics` → `morgan` → `passport` → `localeMiddleware` → `rateLimit` → routes (`protect` / `optionalAuth` / `authorize` / `checkOwnership` / `idempotency` / `requireFeature` / `validate` / `auditLog`) → `notFound` → `errorHandler`.

---

## 🧪 Testing

The test suite uses **Jest**, **Supertest**, and **`mongodb-memory-server`** (15 suites, 64 tests):

```powershell
# Run the full test suite
.\node_modules\.bin\jest.cmd --forceExit

# Or via npm
npm test -- --forceExit

# Run a single integration phase (e.g., Phase 8 / phase14.test.js)
.\node_modules\.bin\jest.cmd tests/integration/phase14.test.js --forceExit --verbose
```

---

## 📚 API Documentation (Swagger)

- **All Endpoints Swagger UI** (non-production): `http://localhost:5000/api/v1/docs`
- **User / Customer Swagger UI**: `http://localhost:5000/api/v1/docs/user` (`.../user.json`)
- **Seller Swagger UI**: `http://localhost:5000/api/v1/docs/seller` (`.../seller.json`)
- **Admin Swagger UI**: `http://localhost:5000/api/v1/docs/admin` (`.../admin.json`)
- **OpenAPI JSON**: `http://localhost:5000/api/v1/docs.json`
- **OpenAPI YAML**: [`src/docs/openapi.yaml`](src/docs/openapi.yaml)

---

## 📝 Server Logs & Terminal Queries

All server application logs and HTTP endpoint hits are written as **single-line JSON** with **IST (`+05:30`)** timestamps into separate environment-specific files inside `logs/` (with sensitive fields like passwords, JWTs, cookies, and authorization headers automatically masked as `[REDACTED]`):

| Environment | API Endpoint Hits | All App Logs | Errors Only (`error` & `5xx`) |
|-------------|-------------------|--------------|-------------------------------|
| **Development** (`NODE_ENV=development`) | `logs/dev-access.log` | `logs/dev-combined.log` | `logs/dev-error.log` |
| **Production** (`NODE_ENV=production`) | `logs/prod-access.log` | `logs/prod-combined.log` | `logs/prod-error.log` |

Each HTTP entry records `timestamp`, `timezone`, `env`, `requestId`, `request` (`method`, `url`, `route`, `ip`, `headers`, `query`, `params`, `body`), `user` (`id`, `email`, `role`), `response` (`statusCode`, `durationMs`, `contentLength`, `headers`, `body`), and `error` details on failures.

### Query Logs by Month, Date, or Time (Terminal)

Using the PowerShell helper [`scripts/logs.ps1`](scripts/logs.ps1) or [`scripts/queryLogs.js`](scripts/queryLogs.js) (`npm run logs`):

```powershell
# By month (YYYY-MM)
.\scripts\logs.ps1 -Month 2026-12
npm run logs -- --month 2026-12

# By exact date (YYYY-MM-DD, today, or yesterday)
.\scripts\logs.ps1 -Date 2026-12-04
.\scripts\logs.ps1 -Date today -Summary
npm run logs -- --date yesterday --type combined

# By IST time prefix or time range (HH:mm or HH:mm:ss)
.\scripts\logs.ps1 -Date 2026-12-04 -Time 17:53
.\scripts\logs.ps1 -Date 2026-12-04 -From 17:50 -To 18:10
npm run logs -- --date 2026-12-04 --from 17:50 --to 18:10

# Filter by environment, log type, HTTP status, method, URL, or search text
.\scripts\logs.ps1 -Env prod -Type access -Status 5xx -Tail 20
.\scripts\logs.ps1 -Env dev -Type error -Month 2026-12
.\scripts\logs.ps1 -Date today -Url /orders -Search invoice

# View all available options
node scripts/queryLogs.js --help
```

Or using native PowerShell commands directly:

```powershell
# Match a specific date/hour prefix in IST
Get-Content logs\dev-access.log | Select-String '"timestamp":"2026-12-04T17:'

# Parse JSON entries in PowerShell
Get-Content logs\dev-access.log | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.timestamp -like '2026-12-04T17:*' }
```
