<p align="center">
  <img src="https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-4.x-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/MongoDB-7.x-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Redis-7.x-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/Stripe-12.x-635BFF?style=for-the-badge&logo=stripe&logoColor=white" alt="Stripe" />
  <img src="https://img.shields.io/badge/Socket.IO-4.x-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License" />
</p>

# 🛒 Ecommerce Backend API

> **Production-ready, feature-complete REST API** for a full-scale ecommerce platform. Built with Node.js, Express, MongoDB, Redis, Stripe, and Socket.IO — designed for performance, security, and real-time experiences.

---

## 📑 Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Architecture](#-architecture)
- [Project Structure](#-project-structure)
- [Prerequisites](#-prerequisites)
- [Getting Started](#-getting-started)
- [Environment Variables](#-environment-variables)
- [NPM Scripts](#-npm-scripts)
- [API Reference](#-api-reference)
  - [Authentication](#authentication)
  - [Users](#users)
  - [Products](#products)
  - [Categories](#categories)
  - [Orders](#orders)
  - [Cart](#cart)
  - [Reviews](#reviews)
  - [Coupons](#coupons)
  - [Payments](#payments)
  - [Wishlist](#wishlist)
  - [Analytics](#analytics)
  - [Health Check](#health-check)
- [Database Models](#-database-models)
- [Authentication & Authorization](#-authentication--authorization)
- [Middleware Pipeline](#-middleware-pipeline)
- [Real-time (WebSockets)](#-real-time-websockets)
- [Background Jobs](#-background-jobs)
- [Caching Strategy](#-caching-strategy)
- [File Uploads](#-file-uploads)
- [Email Notifications](#-email-notifications)
- [Error Handling](#-error-handling)
- [Testing](#-testing)
- [API Documentation (Swagger)](#-api-documentation-swagger)
- [Deployment](#-deployment)
- [Contributing](#-contributing)
- [License](#-license)

---

## ✨ Features

| Category | Highlights |
|----------|-----------|
| **Auth** | JWT (access + refresh tokens), Google OAuth 2.0, email verification, password reset |
| **Products** | Full CRUD, multi-image upload, featured products, related products, advanced filtering/search/pagination |
| **Orders** | Complete order lifecycle with state machine, tracking numbers, admin management |
| **Payments** | Stripe integration (PaymentIntent), webhook handling, admin refunds |
| **Cart** | Persistent server-side cart, coupon application, stock validation |
| **Reviews** | Star ratings, image uploads, likes, aggregate stats per product |
| **Coupons** | Percentage & fixed discount, usage limits, date-range validity, stats |
| **Wishlist** | Save items, move to cart |
| **Categories** | Hierarchical tree structure, slugs, image support |
| **Analytics** | Dashboard KPIs, revenue charts, top products/categories, user growth |
| **Notifications** | Real-time (Socket.IO) + in-app notification center |
| **Security** | Helmet, CORS, rate limiting, XSS/NoSQL injection protection, HPP |
| **Performance** | Redis caching, Gzip/Brotli compression, API query features |
| **Background Jobs** | Token cleanup, abandoned order handling, low-stock alerts, analytics pre-computation |
| **Observability** | Winston structured logging, Morgan HTTP logs, audit trail middleware |

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| **Runtime** | Node.js 18+ |
| **Framework** | Express 4.x |
| **Database** | MongoDB (Mongoose 7.x ODM) |
| **Cache & Queue** | Redis (ioredis) + Bull queues |
| **Authentication** | JWT (jsonwebtoken) + Passport.js (Google OAuth 2.0) |
| **Payments** | Stripe SDK |
| **File Storage** | Cloudinary / AWS S3 / Local (Multer) |
| **Real-time** | Socket.IO 4.x |
| **Email** | Nodemailer (SMTP — works with Mailtrap, SendGrid, SES, etc.) |
| **Validation** | Joi |
| **Logging** | Winston + Morgan |
| **Scheduling** | node-cron |
| **API Docs** | Swagger (OpenAPI 3.0) via swagger-jsdoc + swagger-ui-express |
| **Testing** | Jest + Supertest |
| **Security** | helmet, express-rate-limit, express-mongo-sanitize, xss-clean, hpp |

---

## 🏗 Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Client (Browser / Mobile)            │
│               REST API  ──────────  WebSocket (Socket.IO)   │
└────────────┬────────────────────────────────┬───────────────┘
             │                                │
┌────────────▼────────────────────────────────▼───────────────┐
│                      Express + HTTP Server                  │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  Security │ Rate Limit │ Body Parse │ Auth │ Logger  │   │
│  └──────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │                     API Routes (/api/v1)             │   │
│  │  auth │ users │ products │ orders │ cart │ payments  │   │
│  │  reviews │ categories │ coupons │ wishlist│analytics │   │
│  └───────────────────────┬──────────────────────────────┘   │
│                          │                                  │
│  ┌───────────────────────▼──────────────────────────────┐   │
│  │              Controllers → Services                  │   │
│  └───────────────────────┬──────────────────────────────┘   │
└──────────────────────────┼──────────────────────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
   ┌────▼─────┐    ┌───────▼──────┐   ┌──────▼──────┐
   │ MongoDB  │    │    Redis     │   │   Stripe    │
   │ (Primary │    │ (Cache, Rate │   │  (Payments) │
   │  Store)  │    │  Limit, Jobs)│   │             │
   └──────────┘    └──────────────┘   └─────────────┘
                           │
                   ┌───────▼──────┐
                   │  Bull Queue  │
                   │  (Email,     │
                   │  Cleanup,    │
                   │  Analytics)  │
                   └──────────────┘
```

---

## 📁 Project Structure

```
ecommerce-backend/
├── scripts/                    # CLI utility scripts
│   ├── seed.js                 #   Seed sample data (users, products, orders)
│   ├── createAdmin.js          #   Create the first admin user interactively
│   ├── resetDatabase.js        #   Drop all collections (development only)
│   └── backFillEmail.js        #   Backfill missing email fields
│
├── src/
│   ├── app.js                  # Express app factory (middleware + routes)
│   ├── server.js               # Entry point — boots HTTP, DB, Redis, Socket.IO, jobs
│   │
│   ├── config/                 # Infrastructure configuration
│   │   ├── db.js               #   MongoDB connection (Mongoose)
│   │   ├── redis.js            #   Redis connection (ioredis)
│   │   ├── jwt.js              #   JWT token config (sign, verify, decode)
│   │   ├── passport.js         #   Passport strategies (JWT + Google OAuth)
│   │   ├── cors.js             #   CORS whitelist & options
│   │   ├── rateLimit.js        #   Rate limiter configs (general + auth)
│   │   ├── cloudinary.js       #   Cloudinary SDK setup
│   │   └── aws.js              #   AWS S3 SDK setup
│   │
│   ├── models/                 # Mongoose schemas & models
│   │   ├── User.js             #   User + embedded Address sub-document
│   │   ├── Product.js          #   Product with variants, images, inventory
│   │   ├── Category.js         #   Hierarchical category tree (parent ref)
│   │   ├── Order.js            #   Order with items, status, payment, tracking
│   │   ├── Cart.js             #   Server-side persistent cart
│   │   ├── Review.js           #   Product reviews with ratings & likes
│   │   ├── Coupon.js           #   Discount coupons (percentage / fixed)
│   │   ├── Wishlist.js         #   User wishlist
│   │   ├── Notification.js     #   In-app notifications
│   │   └── RefreshToken.js     #   Refresh token tracking (revocation)
│   │
│   ├── routes/                 # Express route definitions
│   │   ├── index.js            #   Central router — mounts all domain routers
│   │   ├── auth.routes.js      #   Register, login, OAuth, password reset
│   │   ├── user.routes.js      #   Profile, addresses, admin user mgmt
│   │   ├── product.routes.js   #   CRUD, featured, related, nested reviews
│   │   ├── category.routes.js  #   CRUD with image upload
│   │   ├── order.routes.js     #   Create, track, cancel, admin management
│   │   ├── cart.routes.js      #   Add/remove items, apply coupons
│   │   ├── review.routes.js    #   Create, update, delete, like reviews
│   │   ├── coupon.routes.js    #   CRUD + validate + stats
│   │   ├── payment.routes.js   #   PaymentIntent, webhook, refund
│   │   ├── wishlist.routes.js  #   Add/remove, move to cart
│   │   └── analytics.routes.js #   Dashboard, revenue, top products
│   │
│   ├── controllers/            # Request handlers (thin — delegate to services)
│   ├── services/               # Business logic layer
│   │   ├── auth.service.js     #   Token generation, password hashing
│   │   ├── order.service.js    #   Order creation, stock deduction
│   │   ├── payment.service.js  #   Stripe PaymentIntent, refunds
│   │   ├── email.service.js    #   Transactional email templates
│   │   ├── cache.service.js    #   Redis get/set/invalidate helpers
│   │   ├── upload.service.js   #   Cloudinary / S3 upload abstraction
│   │   ├── coupon.service.js   #   Coupon validation logic
│   │   ├── analytics.service.js#   Aggregation pipelines for dashboards
│   │   └── notification.service.js # Create & emit notifications
│   │
│   ├── middleware/             # Express middleware
│   │   ├── auth.middleware.js  #   JWT verification (protect)
│   │   ├── authorize.middleware.js  # Role-based access control
│   │   ├── ownership.middleware.js  # Resource ownership check
│   │   ├── validate.middleware.js   # Joi schema validation
│   │   ├── upload.middleware.js     # Multer file upload config
│   │   ├── cache.middleware.js      # Response caching (Redis)
│   │   ├── security.middleware.js   # Helmet, XSS, HPP, mongo sanitize
│   │   ├── error.middleware.js      # Global error handler
│   │   ├── notFound.middleware.js   # 404 catch-all
│   │   ├── logger.middleware.js     # Morgan HTTP request logging
│   │   └── audit.middleware.js      # Audit trail for sensitive actions
│   │
│   ├── validators/             # Joi validation schemas
│   │   ├── auth.validator.js   #   Register, login, password reset schemas
│   │   ├── product.validator.js#   Create/update product schemas
│   │   ├── order.validator.js  #   Create order, update status schemas
│   │   ├── review.validator.js #   Create/update review schemas
│   │   ├── coupon.validator.js #   Create/update coupon schemas
│   │   └── user.validator.js   #   Profile update, address schemas
│   │
│   ├── sockets/                # WebSocket handlers (Socket.IO)
│   │   ├── index.js            #   Socket.IO initialization & auth
│   │   ├── chat.socket.js      #   Real-time chat between users
│   │   └── notification.socket.js # Push notifications to connected users
│   │
│   ├── events/                 # Event-driven side effects (EventEmitter)
│   │   ├── order.events.js     #   Order confirmation emails, stock updates
│   │   ├── product.events.js   #   Cache invalidation, notifications
│   │   └── user.events.js      #   Welcome email, profile change alerts
│   │
│   ├── jobs/                   # Background scheduled jobs (node-cron)
│   │   ├── cleanup.job.js      #   Expired tokens, old notifications, abandoned orders
│   │   ├── inventory.job.js    #   Low-stock alerts to admin
│   │   ├── analytics.job.js    #   Pre-compute dashboard stats → Redis
│   │   └── email.job.js        #   Process queued transactional emails
│   │
│   ├── docs/                   # API documentation
│   │   ├── openapi.yaml        #   Full OpenAPI 3.0 specification
│   │   └── swagger.js          #   Swagger UI setup & config
│   │
│   └── utils/                  # Shared utilities
│       ├── AppError.js         #   Custom error class with status codes
│       ├── asyncHandler.js     #   Async/await error wrapper
│       ├── apiFeatures.js      #   Filter, sort, paginate, search, select
│       ├── constants.js        #   App-wide constants (timeouts, limits)
│       ├── enums.js            #   Frozen enum objects (roles, statuses)
│       ├── helpers.js          #   Miscellaneous helper functions
│       ├── crypto.js           #   Hashing, token generation utilities
│       ├── logger.js           #   Winston logger configuration
│       ├── pagination.js       #   Pagination helper
│       ├── response.js         #   Standardized API response formatter
│       └── tokenUtils.js       #   JWT helper wrappers
│
├── tests/                      # Test suites
│   ├── unit/                   #   Unit tests
│   ├── integration/            #   Integration tests
│   ├── e2e/                    #   End-to-end tests
│   └── mocks/                  #   Shared test mocks & setup
│
├── uploads/                    # Local file uploads (dev fallback)
├── logs/                       # Winston log files (auto-created)
├── coverage/                   # Jest coverage reports
├── .env.example                # Environment variable template
├── .gitignore
└── package.json
```

---

## 📋 Prerequisites

| Requirement | Version |
|-------------|---------|
| **Node.js** | ≥ 18.x |
| **npm** | ≥ 9.x |
| **MongoDB** | ≥ 6.x (Atlas or local) |
| **Redis** | ≥ 7.x (Upstash, local, or Docker) |
| **Stripe Account** | Test mode keys for development |

---

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Ritesh-907/E-COMMERCE-BACKEND.git
cd ecommerce-backend
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

```bash
cp .env.example .env
```

Open `.env` and fill in your actual values (see [Environment Variables](#-environment-variables) below).

### 4. Seed the database (optional)

```bash
npm run seed          # Populate with sample users, products, orders
```

### 5. Start the development server

```bash
npm run dev           # Starts with nodemon (auto-restart on file changes)
```

The API will be available at:
- **REST API**: `http://localhost:5000/api/v1`
- **Swagger Docs**: `http://localhost:5000/api/v1/docs`
- **Health Check**: `http://localhost:5000/api/v1/health`

---

## 🔐 Environment Variables

Create a `.env` file in the project root. Reference `.env.example` for the full template.

| Variable | Description | Example |
|----------|------------|---------|
| `PORT` | Server port | `5000` |
| `NODE_ENV` | Environment | `development` / `production` |
| `CLIENT_URL` | Frontend origin (CORS + email links) | `http://localhost:3000` |
| `MONGO_URI` | MongoDB connection string | `mongodb+srv://...` |
| `JWT_SECRET` | Access token signing secret | `your-secret-key` |
| `JWT_REFRESH_SECRET` | Refresh token signing secret | `your-refresh-secret` |
| `JWT_EXPIRE` | Access token TTL | `15m` |
| `JWT_REFRESH_EXPIRE` | Refresh token TTL | `7d` |
| `REDIS_URL` | Redis connection URL | `redis://localhost:6379` |
| `SMTP_HOST` | SMTP server host | `sandbox.smtp.mailtrap.io` |
| `SMTP_PORT` | SMTP server port | `2525` |
| `SMTP_USER` | SMTP username | `your-user` |
| `SMTP_PASS` | SMTP password | `your-pass` |
| `EMAIL_FROM` | Sender email address | `noreply@yourstore.com` |
| `CLOUD_NAME` | Cloudinary cloud name | `your-cloud-name` |
| `CLOUD_API_KEY` | Cloudinary API key | `123456789` |
| `CLOUD_API_SECRET` | Cloudinary API secret | `your-secret` |
| `AWS_ACCESS_KEY` | AWS S3 access key | `AKIA...` |
| `AWS_SECRET_KEY` | AWS S3 secret key | `your-secret` |
| `AWS_BUCKET` | S3 bucket name | `my-ecommerce-bucket` |
| `AWS_REGION` | S3 region | `us-east-1` |
| `STRIPE_SECRET_KEY` | Stripe secret key | `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret | `whsec_...` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID | `xxx.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret | `your-secret` |

---

## 📜 NPM Scripts

| Command | Description |
|---------|------------|
| `npm run dev` | Start development server with nodemon (auto-reload) |
| `npm start` | Start production server |
| `npm test` | Run the full Jest test suite |
| `npm run test:unit` | Run unit tests only |
| `npm run test:integration` | Run integration tests only |
| `npm run test:e2e` | Run end-to-end tests only |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Generate coverage report |
| `npm run seed` | Seed database with sample data |
| `npm run seed:clear` | Remove all seeded data |
| `npm run create-admin` | Create the first admin user interactively |
| `npm run reset-db` | Drop all collections (**development only**) |

---

## 📖 API Reference

> **Base URL**: `/api/v1`
>
> **Content-Type**: `application/json`
>
> 🔒 = Requires authentication &nbsp;&nbsp; 👑 = Admin only &nbsp;&nbsp; 🏪 = Seller allowed

---

### Authentication

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `POST` | `/auth/register` | Public | Register a new user account |
| `POST` | `/auth/login` | Public | Login and receive tokens |
| `POST` | `/auth/refresh-token` | Public | Refresh an expired access token |
| `POST` | `/auth/forgot-password` | Public | Request password reset email |
| `PATCH` | `/auth/reset-password/:token` | Public | Reset password with token |
| `GET` | `/auth/verify-email/:token` | Public | Verify email address |
| `GET` | `/auth/google` | Public | Initiate Google OAuth login |
| `GET` | `/auth/google/callback` | Public | Google OAuth callback |
| `POST` | `/auth/logout` | 🔒 | Logout and revoke refresh token |

---

### Users

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `GET` | `/users/me` | 🔒 | Get current user profile |
| `PATCH` | `/users/me` | 🔒 | Update profile (with avatar upload) |
| `PATCH` | `/users/me/password` | 🔒 | Change password |
| `DELETE` | `/users/me` | 🔒 | Deactivate account (soft delete) |
| `POST` | `/users/me/addresses` | 🔒 | Add a shipping address |
| `PATCH` | `/users/me/addresses/:addressId` | 🔒 | Update an address |
| `DELETE` | `/users/me/addresses/:addressId` | 🔒 | Delete an address |
| `PATCH` | `/users/me/addresses/:addressId/default` | 🔒 | Set default address |
| `GET` | `/users/me/notifications` | 🔒 | Get user notifications |
| `PATCH` | `/users/me/notifications/read-all` | 🔒 | Mark all notifications as read |
| `GET` | `/users` | 👑 | List all users (admin) |
| `GET` | `/users/:id` | 👑 | Get user by ID (admin) |
| `PATCH` | `/users/:id` | 👑 | Update user role/status (admin) |
| `DELETE` | `/users/:id` | 👑 | Delete a user (admin) |

---

### Products

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `GET` | `/products` | Public | List products (filter, sort, paginate, search) |
| `GET` | `/products/featured` | Public | Get featured products (cached 1h) |
| `GET` | `/products/:id` | Public | Get product details |
| `GET` | `/products/:id/related` | Public | Get related products |
| `POST` | `/products` | 🔒 👑🏪 | Create product (up to 5 images) |
| `PATCH` | `/products/:id` | 🔒 👑🏪 | Update product (ownership check) |
| `DELETE` | `/products/:id` | 👑 | Delete a product |

**Query Parameters** (GET `/products`):

| Parameter | Type | Description | Example |
|-----------|------|-------------|---------|
| `search` | string | Full-text search on name/description | `?search=laptop` |
| `category` | string | Filter by category ID | `?category=64a...` |
| `price[gte]` | number | Minimum price | `?price[gte]=100` |
| `price[lte]` | number | Maximum price | `?price[lte]=500` |
| `rating[gte]` | number | Minimum average rating | `?rating[gte]=4` |
| `sort` | string | Sort fields (prefix `-` for desc) | `?sort=-price,rating` |
| `fields` | string | Field selection | `?fields=name,price,images` |
| `page` | number | Page number (default: 1) | `?page=2` |
| `limit` | number | Items per page (default: 20) | `?limit=10` |

---

### Categories

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `GET` | `/categories` | Public | List categories (cached 1h). `?format=tree` for nested |
| `GET` | `/categories/:id` | Public | Get category by ID or slug |
| `POST` | `/categories` | 👑 | Create category (with image) |
| `PATCH` | `/categories/:id` | 👑 | Update category |
| `DELETE` | `/categories/:id` | 👑 | Delete category |

---

### Orders

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `POST` | `/orders` | 🔒 | Create a new order |
| `GET` | `/orders/my-orders` | 🔒 | Get current user's orders |
| `GET` | `/orders/:id` | 🔒 | Get order by ID |
| `PATCH` | `/orders/:id/cancel` | 🔒 | Cancel an order |
| `GET` | `/orders/admin/all` | 👑 | List all orders (admin) |
| `PATCH` | `/orders/admin/:id/status` | 👑 | Update order status (admin) |
| `PATCH` | `/orders/admin/:id/tracking` | 👑 | Add tracking number (admin) |

**Order Status Flow:**

```
pending → processing → shipped → delivered
   ↓          ↓
cancelled  cancelled
```

---

### Cart

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `GET` | `/cart` | 🔒 | Get current cart |
| `DELETE` | `/cart` | 🔒 | Clear entire cart |
| `POST` | `/cart/items` | 🔒 | Add item to cart |
| `PATCH` | `/cart/items/:itemId` | 🔒 | Update item quantity (set to 0 to remove) |
| `DELETE` | `/cart/items/:itemId` | 🔒 | Remove item from cart |
| `POST` | `/cart/coupon` | 🔒 | Apply a coupon code |
| `DELETE` | `/cart/coupon` | 🔒 | Remove applied coupon |

---

### Reviews

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `GET` | `/products/:productId/reviews` | Public | List reviews for a product |
| `POST` | `/products/:productId/reviews` | 🔒 | Create a review (up to 3 images) |
| `PATCH` | `/reviews/:id` | 🔒 | Update own review |
| `DELETE` | `/reviews/:id` | 🔒 | Delete own review (admin can delete any) |
| `POST` | `/reviews/:id/like` | 🔒 | Toggle like on a review |

---

### Coupons

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `POST` | `/coupons/validate` | 🔒 | Validate a coupon code |
| `GET` | `/coupons` | 👑 | List all coupons |
| `POST` | `/coupons` | 👑 | Create a coupon |
| `GET` | `/coupons/stats` | 👑 | Get coupon usage statistics |
| `GET` | `/coupons/:id` | 👑 | Get coupon by ID |
| `PATCH` | `/coupons/:id` | 👑 | Update a coupon |
| `DELETE` | `/coupons/:id` | 👑 | Delete a coupon |

---

### Payments

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `POST` | `/payments/create-intent` | 🔒 | Create Stripe PaymentIntent |
| `POST` | `/payments/webhook` | Stripe | Handle Stripe webhook events |
| `POST` | `/payments/refund/:orderId` | 👑 | Issue a refund (full or partial) |

---

### Wishlist

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `GET` | `/wishlist` | 🔒 | Get wishlist items |
| `POST` | `/wishlist` | 🔒 | Add product to wishlist |
| `DELETE` | `/wishlist/:productId` | 🔒 | Remove from wishlist |
| `POST` | `/wishlist/:productId/move-to-cart` | 🔒 | Move wishlist item to cart |

---

### Analytics

| Method | Endpoint | Access | Description |
|--------|---------|--------|-------------|
| `GET` | `/analytics/dashboard` | 👑 | Overall KPI summary (cached 5 min) |
| `GET` | `/analytics/revenue` | 👑 | Revenue chart data |
| `GET` | `/analytics/top-products` | 👑 | Best-selling products |
| `GET` | `/analytics/top-categories` | 👑 | Top categories by sales |
| `GET` | `/analytics/user-growth` | 👑 | User registration growth |

**Revenue Query Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `period` | string | `daily`, `weekly`, or `monthly` |
| `from` | date | Start date (ISO 8601) |
| `to` | date | End date (ISO 8601) |

---

### Health Check

| Method | Endpoint | Description |
|--------|---------|-------------|
| `GET` | `/health` | Lightweight liveness probe (no DB/Redis ping) |
| `GET` | `/health/deep` | Deep health check — pings MongoDB and Redis |

**Response:**

```json
{
  "success": true,
  "status": "healthy",
  "timestamp": "2026-07-08T07:30:00.000Z",
  "uptime": 3600,
  "pid": 12345,
  "env": "development",
  "version": "1.0.0"
}
```

---

## 🗄 Database Models

| Model | Key Fields | Description |
|-------|-----------|-------------|
| **User** | name, email, password, role, addresses[], avatar, isVerified, isActive | User accounts with embedded address sub-documents |
| **Product** | name, slug, description, price, images[], category, stock, seller, isFeatured, averageRating | Product catalog with inventory tracking |
| **Category** | name, slug, image, parent, description | Hierarchical category tree via parent reference |
| **Order** | user, items[], totalAmount, status, paymentStatus, paymentMethod, shippingAddress, trackingNumber | Full order lifecycle management |
| **Cart** | user, items[{product, quantity}], coupon, totalPrice | Server-side persistent shopping cart |
| **Review** | user, product, rating, title, comment, images[], likes[], isVerifiedPurchase | Product reviews with star ratings |
| **Coupon** | code, type, value, minPurchase, maxDiscount, usageLimit, usageCount, validFrom, validUntil | Discount system (percentage or fixed) |
| **Wishlist** | user, products[] | Saved products for later |
| **Notification** | user, type, title, message, isRead, metadata | In-app notification center |
| **RefreshToken** | token, user, expiresAt, isRevoked | Refresh token tracking for revocation |

### User Roles

| Role | Permissions |
|------|------------|
| `user` | Browse, purchase, review, manage own profile/orders/cart/wishlist |
| `seller` | Everything `user` can do + create/manage own products |
| `admin` | Full access — manage all users, orders, products, coupons, analytics |

---

## 🔐 Authentication & Authorization

### JWT Token Flow

```
┌──────────┐     POST /auth/login      ┌──────────┐
│  Client  │ ────────────────────────→  │  Server  │
│          │                            │          │
│          │  ← accessToken (body)      │          │
│          │  ← refreshToken (cookie)   │          │
└──────────┘                            └──────────┘

Request flow:
  Authorization: Bearer <accessToken>

Token refresh:
  POST /auth/refresh-token  → new accessToken (cookie auto-sent)
```

| Token | Storage | TTL | Purpose |
|-------|---------|-----|---------|
| **Access Token** | Response body → client memory | 15 min | API request authentication |
| **Refresh Token** | httpOnly secure cookie | 7 days | Silent re-authentication |

### Auth Flow

1. **Register** → verification email sent
2. **Verify email** → account activated
3. **Login** → `accessToken` (body) + `refreshToken` (httpOnly cookie)
4. **API requests** → `Authorization: Bearer <accessToken>`
5. **Token expired** → `POST /auth/refresh-token` → new access token
6. **Logout** → refresh token revoked, cookie cleared

### Google OAuth 2.0

1. Client redirects to `GET /auth/google`
2. User authenticates with Google
3. Callback at `GET /auth/google/callback` issues JWT tokens
4. Client redirected to frontend with tokens

---

## 🛡 Middleware Pipeline

Middleware is applied in the following order (order matters):

| # | Middleware | Purpose |
|---|-----------|---------|
| 1 | `helmet` | Security HTTP headers |
| 2 | `express-mongo-sanitize` | NoSQL injection prevention |
| 3 | `xss-clean` | Cross-site scripting prevention |
| 4 | `hpp` | HTTP parameter pollution prevention |
| 5 | `compression` | Gzip/Brotli response compression (>1KB) |
| 6 | `cors` | Cross-Origin Resource Sharing |
| 7 | `express.raw` (webhook only) | Raw body for Stripe signature verification |
| 8 | `express.json` | JSON body parsing (10KB limit) |
| 9 | `cookie-parser` | Parse cookies for refresh tokens |
| 10 | `morgan` | HTTP request logging |
| 11 | `passport` | JWT + Google OAuth strategy initialization |
| 12 | `express.static` | Serve local `/uploads` directory |
| 13 | `rate-limit` | 100 req / 15 min per IP (general) |
| 14 | **API Routes** | All `/api/v1/*` handlers |
| 15 | `notFound` | 404 catch-all handler |
| 16 | `errorHandler` | Global error handler (must be last) |

### Per-Route Middleware

| Middleware | Description |
|-----------|-------------|
| `protect` | Verify JWT access token |
| `authorize(roles...)` | Role-based access control |
| `checkOwnership(Model, field)` | Verify resource ownership |
| `validate(schema, source?)` | Joi request body/query validation |
| `uploadSingle(field)` | Single file upload (Multer) |
| `uploadMultiple(field, max)` | Multiple file upload (Multer) |
| `cache(ttlSeconds)` | Redis response caching |
| `auditLog(action)` | Audit trail for sensitive operations |

---

## 📡 Real-time (WebSockets)

Socket.IO is used for real-time features, sharing the same HTTP server as Express.

### Namespaces & Events

| Namespace | Event | Direction | Description |
|-----------|-------|-----------|-------------|
| `/` | `notification:new` | Server → Client | New notification pushed to user |
| `/` | `notification:read` | Client → Server | Mark notification as read |
| `/chat` | `chat:message` | Bidirectional | Real-time chat message |
| `/chat` | `chat:typing` | Client → Server | Typing indicator |

### Connection

```javascript
const socket = io('http://localhost:5000', {
  auth: { token: '<accessToken>' }
});

socket.on('notification:new', (notification) => {
  console.log('New notification:', notification);
});
```

---

## ⏰ Background Jobs

Scheduled with `node-cron`, running as part of the server process:

| Job | Schedule | Description |
|-----|----------|-------------|
| **Cleanup** | Daily | Remove expired refresh tokens, old notifications, mark abandoned orders as cancelled |
| **Inventory** | Daily | Check stock levels, send low-stock alerts to admins |
| **Analytics** | Hourly | Pre-compute dashboard statistics and cache in Redis |
| **Email Queue** | Continuous | Process queued transactional emails via Bull/Redis |

> Jobs are automatically disabled in `NODE_ENV=test` to keep the test process clean.

---

## 🗃 Caching Strategy

Redis is used as a caching layer to reduce database load:

| Resource | TTL | Cache Key Pattern |
|----------|-----|-------------------|
| Product listings | 5 min | `cache:products:*` |
| Featured products | 1 hour | `cache:products:featured` |
| Categories | 1 hour | `cache:categories:*` |
| Analytics dashboard | 5 min | `cache:analytics:dashboard` |

**Cache invalidation** happens automatically via event listeners when data is modified (create, update, delete).

> Redis is **optional** — the application degrades gracefully if Redis is unavailable (cache misses, in-memory rate limiting fallback).

---

## 📤 File Uploads

Supports three storage providers, configured automatically:

| Provider | Config Required | Best For |
|----------|----------------|----------|
| **Cloudinary** | `CLOUD_NAME`, `CLOUD_API_KEY`, `CLOUD_API_SECRET` | Production (images, auto-optimization) |
| **AWS S3** | `AWS_ACCESS_KEY`, `AWS_SECRET_KEY`, `AWS_BUCKET`, `AWS_REGION` | Production (large files, CDN) |
| **Local** | None | Development (saved to `/uploads`) |

**Upload limits:**

| Context | Max Files | Accepted Types |
|---------|-----------|---------------|
| Product images | 5 | JPEG, PNG, WebP |
| Review images | 3 | JPEG, PNG, WebP |
| User avatar | 1 | JPEG, PNG, WebP |
| Category image | 1 | JPEG, PNG, WebP |

---

## 📧 Email Notifications

Transactional emails sent via Nodemailer (SMTP). Supports any SMTP provider:

| Email | Trigger | Description |
|-------|---------|-------------|
| **Welcome** | Registration | Welcome message with verification link |
| **Email Verification** | Registration | Email address verification |
| **Password Reset** | Forgot password | Reset link (expires in 10 min) |
| **Order Confirmation** | Order created | Order details and summary |
| **Order Status Update** | Status changed | Shipping, delivery notifications |
| **Payment Confirmation** | Payment succeeded | Receipt and transaction ID |
| **Low Stock Alert** | Inventory job | Alert to admins (stock ≤ threshold) |

> **Development**: Use [Mailtrap](https://mailtrap.io) to catch emails without sending them to real inboxes.

---

## ❌ Error Handling

All errors follow a consistent JSON format:

```json
{
  "success": false,
  "message": "Human-readable error message",
  "statusCode": 400,
  "stack": "Error stack trace (development only)"
}
```

**Handled error types:**

| Error Type | Status Code | Example |
|-----------|-------------|---------|
| Validation error (Joi) | `400` | Missing required field |
| Authentication error | `401` | Invalid/expired token |
| Authorization error | `403` | Insufficient role/permissions |
| Not found | `404` | Resource doesn't exist |
| Duplicate key (Mongoose) | `409` | Email already registered |
| Cast error (Mongoose) | `400` | Invalid ObjectId format |
| Rate limit exceeded | `429` | Too many requests |
| Multer file error | `400` | File too large / wrong type |
| Server error | `500` | Unexpected internal error |

---

## 🧪 Testing

Tests are organized into three layers:

```bash
tests/
├── unit/           # Isolated function/module tests
├── integration/    # API endpoint tests (supertest)
├── e2e/            # Full user flow tests
└── mocks/          # Shared test helpers & setup
```

### Running Tests

```bash
npm test                  # Run all tests
npm run test:unit         # Unit tests only
npm run test:integration  # Integration tests only
npm run test:e2e          # End-to-end tests only
npm run test:watch        # Watch mode (re-run on save)
npm run test:coverage     # Generate coverage report → /coverage
```

### Test Configuration

- **Framework**: Jest
- **HTTP Testing**: Supertest
- **Timeout**: 30 seconds
- **Environment**: `node`

---

## 📚 API Documentation (Swagger)

Interactive API documentation is available in development mode:

- **Swagger UI**: `http://localhost:5000/api/v1/docs`
- **OpenAPI Spec (JSON)**: `http://localhost:5000/api/v1/docs.json`
- **OpenAPI Spec (YAML)**: [`src/docs/openapi.yaml`](src/docs/openapi.yaml)

> ⚠️ Swagger UI is **disabled in production** for security.

---

## 🚢 Deployment

### Environment Setup

```bash
NODE_ENV=production
```

### Docker (recommended)

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=3s \
  CMD wget --spider http://localhost:5000/api/v1/health || exit 1
CMD ["node", "src/server.js"]
```

### Process Manager (PM2)

```bash
npm install -g pm2
pm2 start src/server.js --name ecommerce-api -i max
pm2 save
pm2 startup
```

### Stripe Webhook (Local Testing)

```bash
stripe listen --forward-to localhost:5000/api/v1/payments/webhook
```

### Production Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Use strong, unique `JWT_SECRET` and `JWT_REFRESH_SECRET`
- [ ] Configure production MongoDB (Atlas recommended)
- [ ] Configure production Redis (Upstash / ElastiCache)
- [ ] Set up Cloudinary or S3 for file storage
- [ ] Configure production SMTP (SendGrid, SES, etc.)
- [ ] Set real Stripe keys (`sk_live_...`)
- [ ] Enable HTTPS (TLS termination at load balancer / reverse proxy)
- [ ] Set `CLIENT_URL` to your production frontend domain
- [ ] Configure log rotation for Winston log files

---

## 🤝 Contributing

1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** your changes (`git commit -m 'feat: add amazing feature'`)
4. **Push** to the branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

### Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/):

| Prefix | Usage |
|--------|-------|
| `feat:` | New feature |
| `fix:` | Bug fix |
| `docs:` | Documentation changes |
| `refactor:` | Code refactoring |
| `test:` | Adding or updating tests |
| `chore:` | Maintenance tasks |

---

## 📄 License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

---

<p align="center">
  Built with ❤️ by <a href="https://github.com/Ritesh-907">Ritesh</a>
</p>
