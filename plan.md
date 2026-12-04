# Postman End-to-End Testing Plan (`plan.md`)

A chronological, dependency-ordered guide to run **every single endpoint** of the E-Commerce Backend API in Postman from scratch—starting from database setup and authentication all the way through checkout, fulfillment, marketplace payouts, analytics, and destructive GDPR/cleanup tests.

> **Why order matters:** Several endpoints depend on state created earlier (e.g., you need an approved **Seller** before listing a seller product, a **Category** before creating a **Product**, a **Wallet balance** before placing a `wallet` order or subscription, and a **Delivered/Paid Order** before submitting a **Return/RMA** or verified **Review**). Follow Steps **0 → 22** in order for zero blockers.

---

## Step 0: Server, Database & Seed Setup

1. Ensure **MongoDB** and **Redis** are running locally (or configure Atlas / Upstash in `.env`).
2. Copy `.env.example` to `.env` if you haven't already and set at minimum `PORT=5000`, `MONGO_URI`, `REDIS_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET`.
3. Seed sample accounts, categories, and products:
   ```powershell
   npm run seed
   ```
   This creates three ready-to-use accounts:
   | Role | Email | Password |
   | :--- | :--- | :--- |
   | **Admin** | `admin@test.com` | `Admin123!` |
   | **Seller** | `seller@test.com` | `Seller123!` |
   | **Customer** | `user@test.com` | `User1234!` |
4. Start the API server:
   ```powershell
   npm run dev
   ```
5. **Optional — Auto-generate a Postman Collection JSON:**
   You can also import the OpenAPI spec directly into Postman (**Import → Link** → `http://localhost:5000/api/v1/docs.json`) or run `node scripts/generatePostman.js` to generate a starter collection file, then follow this plan step-by-step.

---

## Step 1: Configure Postman Environment Variables

Create a Postman Environment named **`Ecommerce Local`** with these initial variables:

| Variable | Initial Value | Auto-saved / Notes |
| :--- | :--- | :--- |
| `rootUrl` | `http://localhost:5000` | Root host for `/health`, `/metrics`, `/admin/queues` |
| `baseUrl` | `http://localhost:5000/api/v1` | Base prefix for all REST endpoints |
| `adminToken` | _(empty)_ | Saved after Admin login |
| `sellerToken` | _(empty)_ | Saved after Seller login |
| `userToken` | _(empty)_ | Saved after Customer login |
| `tempUserToken` | _(empty)_ | Disposable user for password reset & GDPR erase |
| `apiKey` | _(empty)_ | Saved in Step 6 (`POST /api-keys`) |
| `mfaToken` | _(empty)_ | Saved if MFA is enabled |
| `categoryId` | _(empty)_ | Saved in Step 8 |
| `productId` | _(empty)_ | Saved in Step 8 |
| `variantId` | _(empty)_ | Saved in Step 8 |
| `questionId` | _(empty)_ | Saved in Step 10 |
| `alertId` | _(empty)_ | Saved in Step 10 |
| `couponCode` | `SAVE20` | Saved in Step 11 |
| `couponId` | _(empty)_ | Saved in Step 11 |
| `flashSaleId` | _(empty)_ | Saved in Step 11 |
| `bundleId` | _(empty)_ | Saved in Step 11 |
| `giftCardCode` | _(empty)_ | Saved in Step 12 |
| `giftCardId` | _(empty)_ | Saved in Step 12 |
| `cartItemId` | _(empty)_ | Saved in Step 13 |
| `reservationId` | _(empty)_ | Saved in Step 14 |
| `orderId` | _(empty)_ | Saved in Step 14 |
| `codOrderId` | _(empty)_ | Saved in Step 14 (for cancel test) |
| `paymentIntentId` | _(empty)_ | Saved in Step 15 |
| `subOrderId` | _(empty)_ | Saved in Step 16 |
| `payoutId` | _(empty)_ | Saved in Step 16 |
| `reviewId` | _(empty)_ | Saved in Step 17 |
| `returnId` | _(empty)_ | Saved in Step 18 |
| `subscriptionId` | _(empty)_ | Saved in Step 19 |
| `notificationId` | _(empty)_ | Saved in Step 20 |
| `ticketId` | _(empty)_ | Saved in Step 20 |
| `webhookId` | _(empty)_ | Saved in Step 21 |
| `taxRuleId` | _(empty)_ | Saved in Step 5 |
| `userId` | _(empty)_ | Customer `_id` |
| `sellerId` | _(empty)_ | Seller profile `_id` |
| `addressId` | _(empty)_ | Saved in Step 6 |
| `sessionId` | _(empty)_ | Saved in Step 3 |

> **Tip (Auth header per request):** For Admin endpoints set **Authorization → Bearer Token** to `{{adminToken}}`, for Seller endpoints use `{{sellerToken}}`, and for Customer endpoints use `{{userToken}}`.

---

## Step 2: System Health, Docs & Observability (No Auth)

Run these first to confirm MongoDB, Redis, Swagger, and metrics are up.

| # | Method | URL | Purpose | Notes / Expected |
| :-: | :--- | :--- | :--- | :--- |
| 2.1 | `GET` | `{{rootUrl}}/` | Root sanity banner | `200 OK` HTML |
| 2.2 | `GET` | `{{rootUrl}}/health` | Root liveness probe | `200 OK` `{ status: "healthy" }` |
| 2.3 | `GET` | `{{rootUrl}}/health/live` | Kubernetes liveness alias | `200 OK` |
| 2.4 | `GET` | `{{rootUrl}}/health/ready` | Readiness (Mongo + Redis ping) | `200 OK` `{ status: "ready" }` |
| 2.5 | `GET` | `{{rootUrl}}/metrics` | Prometheus metrics scrape | `200 OK` `text/plain` |
| 2.6 | `GET` | `{{baseUrl}}/health` | Versioned liveness probe | `200 OK` |
| 2.7 | `GET` | `{{baseUrl}}/health/live` | Versioned K8s liveness | `200 OK` |
| 2.8 | `GET` | `{{baseUrl}}/health/ready` | Versioned K8s readiness | `200 OK` |
| 2.9 | `GET` | `{{baseUrl}}/health/deep` | Deprecated readiness check | Check `Deprecation` & `Sunset` headers |
| 2.10 | `GET` | `{{baseUrl}}/health/metrics` | Versioned Prometheus metrics | `200 OK` `text/plain` |
| 2.11 | `GET` | `{{baseUrl}}/docs` | Full Swagger UI (in browser) | Available when `NODE_ENV !== "production"` |
| 2.12 | `GET` | `{{baseUrl}}/docs/user` | Customer / User Swagger UI | Filtered to public & customer APIs (`docs/user.json`) |
| 2.13 | `GET` | `{{baseUrl}}/docs/seller` | Seller Swagger UI | Filtered to seller & catalog APIs (`docs/seller.json`) |
| 2.14 | `GET` | `{{baseUrl}}/docs/admin` | Admin Swagger UI | Filtered to admin operations (`docs/admin.json`) |
| 2.15 | `GET` | `{{baseUrl}}/docs.json` | OpenAPI JSON spec | Importable into Postman |
| 2.16 | `GET` | `{{baseUrl}}/docs.yaml` | OpenAPI YAML spec | `200 OK` |

---

## Step 3: Authentication & Session Management

### 3.1 Register a Disposable Customer (for new signup + GDPR tests later)
- **Method & URL:** `POST {{baseUrl}}/auth/register`
- **Auth:** No Auth
- **Body (`raw` JSON):**
  ```json
  {
    "name": "Postman Tester",
    "email": "postman.tester@example.com",
    "password": "TesterPassword123!",
    "confirmPassword": "TesterPassword123!"
  }
  ```
- **Postman Post-response Script:**
  ```javascript
  const json = pm.response.json();
  if (json.accessToken) pm.environment.set("tempUserToken", json.accessToken);
  ```

### 3.2 Login as Seeded Admin, Seller & Customer
Run `POST {{baseUrl}}/auth/login` three times to populate all three role tokens:

1. **Admin Login:**
   ```json
   { "email": "admin@test.com", "password": "Admin123!" }
   ```
   Save `accessToken` → `adminToken`.
2. **Seller Login:**
   ```json
   { "email": "seller@test.com", "password": "Seller123!" }
   ```
   Save `accessToken` → `sellerToken`.
3. **Customer Login:**
   ```json
   { "email": "user@test.com", "password": "User1234!" }
   ```
   Save `accessToken` → `userToken` and `data.user._id` → `userId`.
   > Postman automatically stores the `refreshToken` `httpOnly` cookie in its Cookie Jar for `localhost`.

### 3.3 Remaining Auth Endpoints
| # | Method | URL | Auth | Body / Notes |
| :-: | :--- | :--- | :--- | :--- |
| 3.4 | `POST` | `{{baseUrl}}/auth/refresh-token` | Cookie | Rotates access token via Postman cookie jar |
| 3.5 | `POST` | `{{baseUrl}}/auth/forgot-password` | No Auth | `{ "email": "postman.tester@example.com" }` (check server logs/Mailtrap for token) |
| 3.6 | `PATCH` | `{{baseUrl}}/auth/reset-password/:token` | No Auth | `{ "password": "NewPassword123!", "confirmPassword": "NewPassword123!" }` |
| 3.7 | `GET` | `{{baseUrl}}/auth/verify-email/:token` | No Auth | Paste verification token from email/DB |
| 3.8 | `POST` | `{{baseUrl}}/auth/resend-verification` | No Auth | `{ "email": "postman.tester@example.com" }` (re-issues fresh token if expired/lost) |
| 3.9 | `GET` | `{{baseUrl}}/auth/sessions` | `{{userToken}}` | Lists active sessions; copy an `_id` → `sessionId` |
| 3.10 | `DELETE` | `{{baseUrl}}/auth/sessions/{{sessionId}}` | `{{userToken}}` | Revokes that specific session |
| 3.11 | `GET` | `{{baseUrl}}/auth/google` | Browser | Redirects to Google OAuth consent screen (`GOOGLE_CLIENT_ID` required) |
| 3.12 | `GET` | `{{baseUrl}}/auth/google/callback` | Browser | OAuth callback endpoint |

> **Save for Step 22:** `DELETE {{baseUrl}}/auth/sessions` and `POST {{baseUrl}}/auth/logout` are best run at the end so your `{{userToken}}` stays valid throughout the plan.

---

## Step 4: Multi-Factor Authentication (MFA) Lifecycle

Test MFA on the **disposable user** (`{{tempUserToken}}`) so you don't lock out your main test login.

1. `GET {{baseUrl}}/mfa/status` (`{{tempUserToken}}`) → `{ enabled: false }`.
2. `POST {{baseUrl}}/mfa/setup` (`{{tempUserToken}}`) → Returns `secret`, `otpauthUrl`, and `qrCodeDataUrl` (scan in Google Authenticator or open `http://localhost:5000/authenticator`).
3. `POST {{baseUrl}}/mfa/verify-setup` (`{{tempUserToken}}`):
   ```json
   { "totpCode": "123456" }
   ```
   Save one of the returned 16-char `backupCodes`!
4. `POST {{baseUrl}}/auth/login` with `postman.tester@example.com` → Now returns `mfaRequired: true` and `mfaToken`. Save `mfaToken`.
5. `POST {{baseUrl}}/mfa/verify` (**No Auth**):
   ```json
   {
     "mfaToken": "{{mfaToken}}",
     "totpCode": "123456"
   }
   ```
   *(Or replace `totpCode` with `"backupCode": "A1B2C3D4E5F60718"`.)* Save the returned `accessToken` → `tempUserToken`.
6. `POST {{baseUrl}}/mfa/backup-codes` (`{{tempUserToken}}`):
   ```json
   { "totpCode": "123456" }
   ```
7. `DELETE {{baseUrl}}/mfa/disable` (`{{tempUserToken}}`):
   ```json
   {
     "password": "TesterPassword123!",
     "totpCode": "123456"
   }
   ```

---

## Step 5: Admin Platform Configuration (Flags, Currencies & Tax Rules)

Run these with **`{{adminToken}}`** so downstream checkout, localization, and subscriptions behave as configured.

1. **List Feature Flags:** `GET {{baseUrl}}/feature-flags` (`{{adminToken}}` or No Auth).
2. **Upsert `subscriptions` Feature Flag (ensure enabled):**
   `PUT {{baseUrl}}/feature-flags/subscriptions` (`{{adminToken}}`)
   ```json
   {
     "name": "Auto-Reorder Subscriptions",
     "description": "Enable recurring checkout subscriptions",
     "enabled": true,
     "rolloutPercentage": 100,
     "allowedRoles": []
   }
   ```
3. **Get Single Flag:** `GET {{baseUrl}}/feature-flags/subscriptions`.
4. **Sync Live Free Currency Rates (Optional):**
   `POST {{baseUrl}}/currencies/admin/sync` (`{{adminToken}}`)
   ```json
   { "overwriteManual": false }
   ```
5. **Upsert Manual Multi-Currency Rate (`EUR`):**
   `PUT {{baseUrl}}/currencies/admin/EUR` (`{{adminToken}}`)
   ```json
   {
     "name": "Euro",
     "symbol": "€",
     "rate": 0.92,
     "isActive": true
   }
   ```
6. **List & Convert Currencies (Public):**
   - `GET {{baseUrl}}/currencies`
   - `GET {{baseUrl}}/currencies/convert?amount=100&from=USD&to=EUR`
6. **Create Regional Tax Rule:**
   `POST {{baseUrl}}/tax-rules` (`{{adminToken}}`)
   ```json
   {
     "country": "US",
     "state": "CA",
     "name": "California Sales Tax",
     "rate": 0.0825,
     "isActive": true
   }
   ```
   Save `data.taxRule._id` → `taxRuleId`.
7. **List, Update & Preview Tax Rules:**
   - `GET {{baseUrl}}/tax-rules` (`{{adminToken}}`)
   - `PATCH {{baseUrl}}/tax-rules/{{taxRuleId}}` (`{{adminToken}}`) → `{ "rate": 0.085 }`
   - `POST {{baseUrl}}/tax-rules/preview` (**Public**):
     ```json
     {
       "itemsPrice": 200,
       "shippingAddress": { "country": "US", "state": "CA" }
     }
     ```

---

## Step 6: User Profile, Addresses, API Keys & Admin User Controls

### 6.1 Customer Self-Service (`{{userToken}}`)
1. `GET {{baseUrl}}/users/me`
2. `PATCH {{baseUrl}}/users/me` (`raw` JSON or `form-data` with `avatar` image file):
   ```json
   { "name": "Test Customer", "phone": "+1-555-0199" }
   ```
3. `POST {{baseUrl}}/users/me/addresses`:
   ```json
   {
     "street": "742 Evergreen Terrace",
     "city": "Los Angeles",
     "state": "CA",
     "zip": "90001",
     "country": "US",
     "phone": "+1-555-0199",
     "label": "Home",
     "isDefault": true
   }
   ```
   Save the created address `_id` → `addressId`.
4. `PATCH {{baseUrl}}/users/me/addresses/{{addressId}}` → `{ "label": "Office" }`
5. `PATCH {{baseUrl}}/users/me/addresses/{{addressId}}/default`
6. `DELETE {{baseUrl}}/users/me/addresses/{{addressId}}` *(optional—add another back if you want one saved)*
7. `PATCH {{baseUrl}}/users/me/password` (test on `{{tempUserToken}}` or revert right after):
   ```json
   {
     "currentPassword": "TesterPassword123!",
     "newPassword": "TesterPassword123!",
     "confirmPassword": "TesterPassword123!"
   }
   ```

### 6.2 Developer API Keys (`{{userToken}}`)
1. `POST {{baseUrl}}/api-keys`:
   ```json
   {
     "name": "Postman Integration Key",
     "permissions": ["read:products", "read:orders"],
     "expiresInDays": 30,
     "env": "test"
   }
   ```
   Save `data.rawKey` → `apiKey` and `data.apiKey.id` → `apiKeyId`.
2. **Test API Key Auth:** Call `GET {{baseUrl}}/orders/my-orders` with **no** Bearer token and header `X-API-Key: {{apiKey}}`.
3. `GET {{baseUrl}}/api-keys` (`{{userToken}}`)
4. `POST {{baseUrl}}/api-keys/{{apiKeyId}}/rotate` (`{{userToken}}`) → update `apiKey` with new `rawKey`.
5. `DELETE {{baseUrl}}/api-keys/{{apiKeyId}}` (`{{userToken}}`)

### 6.3 Admin User Management (`{{adminToken}}`)
1. `GET {{baseUrl}}/users?page=1&limit=10`
2. `GET {{baseUrl}}/users/{{userId}}`
3. `PATCH {{baseUrl}}/users/{{userId}}` → `{ "isActive": true }`

---

## Step 7: Multi-Vendor Marketplace Onboarding & Verification

Use **`{{tempUserToken}}`** (so `user@test.com` stays a regular customer) to test seller application & admin approval, and **`{{sellerToken}}`** for pre-seeded seller routes.

1. **Apply as Seller (`{{tempUserToken}}`):**
   `POST {{baseUrl}}/sellers/apply`
   ```json
   {
     "storeName": "Acme Gadgets Store",
     "description": "Quality electronics and accessories.",
     "supportEmail": "support@acmegadgets.test",
     "supportPhone": "+1-555-0144",
     "businessAddress": {
       "street": "100 Market St",
       "city": "San Francisco",
       "state": "CA",
       "zip": "94105",
       "country": "US"
     }
   }
   ```
   Save `data.seller._id` → `sellerId`.
2. **Admin Lists & Approves Seller (`{{adminToken}}`):**
   - `GET {{baseUrl}}/sellers/admin/all?status=pending`
   - `PATCH {{baseUrl}}/sellers/admin/{{sellerId}}/verify`
     ```json
     {
       "status": "approved",
       "commissionRate": 0.1
     }
     ```
   > **Note:** Once approved, re-login as `postman.tester@example.com` so the JWT reflects the upgraded `seller` role, or continue using `{{sellerToken}}`.
3. **Seller Profile Self-Service (`{{sellerToken}}` or `{{tempUserToken}}`):**
   - `GET {{baseUrl}}/sellers/me/profile`
   - `PATCH {{baseUrl}}/sellers/me/profile` → `{ "description": "Updated official storefront description." }`
4. **Public Storefronts (No Auth):**
   - `GET {{baseUrl}}/sellers`
   - `GET {{baseUrl}}/sellers/{{sellerId}}` *(accepts `_id` or `slug`)*

---

## Step 8: Categories, Products & Bulk CSV/JSON Import/Export

### 8.1 Categories (`{{adminToken}}`)
1. `POST {{baseUrl}}/categories` (`form-data` with optional `image`, or `raw` JSON):
   ```json
   {
     "name": "Smart Home",
     "order": 10,
     "isActive": true
   }
   ```
   Save `data.category._id` → `categoryId`.
2. `GET {{baseUrl}}/categories` (Public)
3. `GET {{baseUrl}}/categories?format=tree` (Public nested tree)
4. `GET {{baseUrl}}/categories/{{categoryId}}` (Public, accepts ID or slug)
5. `PATCH {{baseUrl}}/categories/{{categoryId}}` (`{{adminToken}}`) → `{ "order": 11 }`

### 8.2 Create & Update Product (`{{sellerToken}}` or `{{adminToken}}`)
1. `POST {{baseUrl}}/products` (`{{sellerToken}}`):
   ```json
   {
     "name": "Smart Wi-Fi Thermostat Pro",
     "description": "Energy-saving programmable smart thermostat with room sensors, voice assistant support, and mobile app control.",
     "shortDesc": "Wi-Fi programmable smart thermostat",
     "price": 149.99,
     "comparePrice": 189.99,
     "category": "{{categoryId}}",
     "stock": 50,
     "sku": "THERM-PRO-001",
     "brand": "EcoTech",
     "tags": ["smart-home", "wifi", "energy-saver"],
     "isFeatured": true,
     "isPublished": true,
     "attributes": { "color": "Matte Black", "warrantyYears": 2 },
     "variants": [
       {
         "sku": "THERM-PRO-BLK",
         "attributes": { "color": "Black" },
         "price": 149.99,
         "stock": 30,
         "isDefault": true
       },
       {
         "sku": "THERM-PRO-WHT",
         "attributes": { "color": "White" },
         "price": 159.99,
         "stock": 20,
         "isDefault": false
       }
     ],
     "bulkPricing": [
       { "minQuantity": 5, "unitPrice": 135.00 },
       { "minQuantity": 10, "unitPrice": 120.00 }
     ],
     "translations": {
       "es": {
         "name": "Termostato Inteligente Wi-Fi Pro",
         "shortDesc": "Termostato programable inteligente"
       }
     }
   }
   ```
   Save `data.product._id` → `productId` and `data.product.variants[0]._id` → `variantId`.
2. **Update Product (`{{sellerToken}}`):**
   `PATCH {{baseUrl}}/products/{{productId}}`
   ```json
   { "stock": 60, "isPublished": true }
   ```
   *(You can also upload up to 5 images via `form-data` field `images`.)*

### 8.3 Bulk Import & Export (`{{sellerToken}}` or `{{adminToken}}`)
1. `POST {{baseUrl}}/bulk/products/import`:
   ```json
   {
     "products": [
       {
         "name": "Smart Motion Sensor",
         "description": "Compact Zigbee motion and temperature sensor for smart home automations and alerts.",
         "price": 29.99,
         "category": "{{categoryId}}",
         "stock": 100,
         "sku": "SENSOR-001",
         "isPublished": true
       }
     ]
   }
   ```
2. `GET {{baseUrl}}/bulk/products/export?format=csv` (or `?format=json`)
3. `GET {{baseUrl}}/bulk/orders/export?format=json` (or `?format=csv`)

---

## Step 9: Catalog Discovery, Search Facets, Localization & Recommendations

Run these as **Public** (or with `{{userToken}}` where noted) to inspect products and record a view history:

| # | Method | URL | Headers / Auth | Purpose |
| :-: | :--- | :--- | :--- | :--- |
| 9.1 | `GET` | `{{baseUrl}}/products?page=1&limit=10&sort=-createdAt` | Public | Paginated product catalog |
| 9.2 | `GET` | `{{baseUrl}}/products/featured` | Public | Featured products (cached) |
| 9.3 | `GET` | `{{baseUrl}}/products/search/facets?search=thermostat&minPrice=50&maxPrice=300` | Public | Faceted search (brands, price buckets, tags) |
| 9.4 | `GET` | `{{baseUrl}}/products/search/autocomplete?q=smart` | Public | Fast typeahead suggestions |
| 9.5 | `GET` | `{{baseUrl}}/products/{{productId}}` | `{{userToken}}` | Logs view in user's recently-viewed history |
| 9.6 | `GET` | `{{baseUrl}}/products/{{productId}}?lang=es&currency=EUR` | `Accept-Language: es`, `X-Currency: EUR` | Localized name + EUR converted display price |
| 9.7 | `GET` | `{{baseUrl}}/products/{{productId}}/related` | Public | Related products in same category |
| 9.8 | `GET` | `{{baseUrl}}/products/{{productId}}/frequently-bought-together` | Public | Co-purchased product suggestions |
| 9.9 | `GET` | `{{baseUrl}}/products/recommendations/recently-viewed` | `{{userToken}}` | Recently viewed items for authenticated customer |

---

## Step 10: Product Q&A, Stock/Price Alerts & Wishlist

### 10.1 Product Q&A (`/products/:productId/questions`)
1. **Ask Question (`{{userToken}}`):** `POST {{baseUrl}}/products/{{productId}}/questions`
   ```json
   { "question": "Does this thermostat require a C-wire for installation?" }
   ```
   Save `data.question._id` → `questionId`.
2. **List Questions (Public):** `GET {{baseUrl}}/products/{{productId}}/questions`
3. **Answer Question (`{{sellerToken}}` or `{{adminToken}}`):**
   `POST {{baseUrl}}/products/{{productId}}/questions/{{questionId}}/answers`
   ```json
   { "answer": "A C-wire is recommended, and a power adapter kit is included in the box." }
   ```
4. **Mark Helpful (`{{userToken}}`):** `POST {{baseUrl}}/products/{{productId}}/questions/{{questionId}}/helpful`
5. **Delete Question (`{{userToken}}` or `{{adminToken}}`):** *(Run now or save for cleanup)* `DELETE {{baseUrl}}/products/{{productId}}/questions/{{questionId}}`

### 10.2 Back-in-Stock & Price-Drop Alerts (`{{userToken}}`)
1. `POST {{baseUrl}}/alerts`
   ```json
   {
     "productId": "{{productId}}",
     "variantId": "{{variantId}}",
     "alertType": "price_drop",
     "targetPrice": 129.99
   }
   ```
   Save `data.alert._id` → `alertId`.
   *(To test `back_in_stock`, set `alertType: "back_in_stock"` and omit `targetPrice`.)*
2. `GET {{baseUrl}}/alerts?isActive=true`
3. `DELETE {{baseUrl}}/alerts/{{alertId}}`

### 10.3 Wishlist (`{{userToken}}`)
1. `POST {{baseUrl}}/wishlist` → `{ "productId": "{{productId}}" }`
2. `GET {{baseUrl}}/wishlist`
3. `POST {{baseUrl}}/wishlist/{{productId}}/move-to-cart` *(moves item to cart & removes from wishlist)*
4. Add again (`POST /wishlist`) and test `DELETE {{baseUrl}}/wishlist/{{productId}}`

---

## Step 11: Promotions — Coupons, Flash Sales & Product Bundles

### 11.1 Coupons
1. **Create Coupon (`{{adminToken}}`):** `POST {{baseUrl}}/coupons`
   ```json
   {
     "code": "SAVE20",
     "type": "percentage",
     "discount": 20,
     "minOrderValue": 50,
     "maxDiscount": 100,
     "usageLimit": 500,
     "userLimit": 5,
     "expiryDate": "2027-12-31T23:59:59.000Z",
     "isActive": true,
     "description": "20% off orders over $50"
   }
   ```
   Save `data.coupon._id` → `couponId`.
2. **Validate Coupon (`{{userToken}}`):** `POST {{baseUrl}}/coupons/validate`
   ```json
   { "code": "SAVE20", "orderTotal": 150 }
   ```
3. **Admin Coupon Reads & Update (`{{adminToken}}`):**
   - `GET {{baseUrl}}/coupons`
   - `GET {{baseUrl}}/coupons/stats`
   - `GET {{baseUrl}}/coupons/{{couponId}}`
   - `PATCH {{baseUrl}}/coupons/{{couponId}}` → `{ "description": "Updated 20% promo" }`

### 11.2 Flash Sales
1. **Create Flash Sale (`{{adminToken}}`):** `POST {{baseUrl}}/flash-sales`
   ```json
   {
     "title": "Weekend Tech Flash Sale",
     "description": "Limited-time discount on smart home gear",
     "startsAt": "2026-01-01T00:00:00.000Z",
     "endsAt": "2027-12-31T23:59:59.000Z",
     "isActive": true,
     "items": [
       {
         "product": "{{productId}}",
         "salePrice": 119.99,
         "maxQuantityPerUser": 3,
         "totalQuota": 25
       }
     ]
   }
   ```
   Save `data.flashSale._id` → `flashSaleId`.
2. **Get Active Flash Sales (Public):** `GET {{baseUrl}}/flash-sales/active`
3. **Admin List & Update (`{{adminToken}}`):**
   - `GET {{baseUrl}}/flash-sales`
   - `PATCH {{baseUrl}}/flash-sales/{{flashSaleId}}` → `{ "title": "Extended Tech Flash Sale" }`
   *(Deactivate/delete in Step 22 if you want regular pricing during checkout, or keep active to see flash pricing apply!)*

### 11.3 Product Bundles
Grab a **second published product ID** from `GET {{baseUrl}}/products` and store it in `product2Id` (a bundle requires at least 2 items).
1. **Create Bundle (`{{sellerToken}}` or `{{adminToken}}`):** `POST {{baseUrl}}/bundles`
   ```json
   {
     "name": "Complete Smart Home Starter Bundle",
     "description": "Thermostat Pro + Motion Sensor value pack",
     "items": [
       { "product": "{{productId}}", "quantity": 1 },
       { "product": "{{product2Id}}", "quantity": 1 }
     ],
     "bundlePrice": 155.00,
     "isPublished": true
   }
   ```
   Save `data.bundle._id` → `bundleId`.
2. **List & Get Bundle (Public):**
   - `GET {{baseUrl}}/bundles`
   - `GET {{baseUrl}}/bundles/{{bundleId}}`
3. **Update Bundle (`{{sellerToken}}`):** `PATCH {{baseUrl}}/bundles/{{bundleId}}` → `{ "bundlePrice": 150.00 }`
4. **Add Bundle to Cart (`{{userToken}}`):** `POST {{baseUrl}}/bundles/{{bundleId}}/add-to-cart`

---

## Step 12: Gift Cards, Store Credit Wallet & Loyalty Rewards

Run these so `{{userToken}}` builds wallet credit and loyalty points before checkout.

### 12.1 Gift Cards
1. **Admin Creates Gift Card (`{{adminToken}}`):** `POST {{baseUrl}}/gift-cards/admin`
   ```json
   {
     "amount": 50,
     "code": "GIFT50TEST",
     "message": "Welcome bonus gift card"
   }
   ```
   Save `data.giftCard._id` → `giftCardId`.
2. **Customer Checks Balance (`{{userToken}}`):** `GET {{baseUrl}}/gift-cards/balance/GIFT50TEST`
3. **Customer Redeems to Wallet (`{{userToken}}`):** `POST {{baseUrl}}/gift-cards/redeem-to-wallet`
   ```json
   { "code": "GIFT50TEST" }
   ```
4. **Customer Purchases Another Gift Card (`{{userToken}}`):** `POST {{baseUrl}}/gift-cards/purchase`
   *(Requires wallet balance from step 3!)*
   ```json
   {
     "amount": 25,
     "recipientEmail": "friend@example.com",
     "message": "Happy Birthday!"
   }
   ```
   Save returned `data.giftCard.code` → `giftCardCode` (can be used at checkout in Step 14!).
5. **View My Gift Cards (`{{userToken}}`):** `GET {{baseUrl}}/gift-cards/my`
6. **Admin List & Deactivate (`{{adminToken}}`):**
   - `GET {{baseUrl}}/gift-cards/admin`
   - *(Optional)* `PATCH {{baseUrl}}/gift-cards/admin/{{giftCardId}}/deactivate`

### 12.2 Wallet (`Store Credit`)
1. **Admin Credits Customer Wallet (`{{adminToken}}`):** `POST {{baseUrl}}/wallet/admin/{{userId}}/adjust`
   ```json
   {
     "type": "credit",
     "amount": 500,
     "description": "Postman E2E test wallet funding"
   }
   ```
2. **Customer Views Wallet & Ledger (`{{userToken}}`):**
   - `GET {{baseUrl}}/wallet`
   - `GET {{baseUrl}}/wallet/transactions?page=1&limit=20&type=credit`
3. **Customer Initiates Stripe Top-Up (`{{userToken}}`):**
   `POST {{baseUrl}}/wallet/topup` with Header `Idempotency-Key: wallet-topup-001`
   ```json
   { "amount": 25.00 }
   ```
   *(Returns Stripe `clientSecret` when `STRIPE_SECRET_KEY` is configured.)*
4. **Admin Inspect & Freeze/Unfreeze (`{{adminToken}}`):**
   - `GET {{baseUrl}}/wallet/admin/{{userId}}`
   - `PATCH {{baseUrl}}/wallet/admin/{{userId}}/freeze` → `{ "isFrozen": true }`
   - `PATCH {{baseUrl}}/wallet/admin/{{userId}}/freeze` → `{ "isFrozen": false }` *(make sure you unfreeze before Step 14!)*

### 12.3 Loyalty Rewards
1. **Admin Awards Points (`{{adminToken}}`):** `POST {{baseUrl}}/loyalty/admin/{{userId}}/award`
   ```json
   {
     "points": 500,
     "description": "VIP welcome points"
   }
   ```
2. **Customer Checks Balance & History (`{{userToken}}`):**
   - `GET {{baseUrl}}/loyalty`
   - `GET {{baseUrl}}/loyalty/transactions`
3. **Customer Redeems Points to Wallet (`{{userToken}}`):** `POST {{baseUrl}}/loyalty/redeem`
   *(Minimum 100 points)*
   ```json
   { "points": 100 }
   ```

---

## Step 13: Shopping Cart Flow (`{{userToken}}`)

1. `GET {{baseUrl}}/cart`
2. `POST {{baseUrl}}/cart/items`:
   ```json
   { "productId": "{{productId}}", "quantity": 2 }
   ```
   Save `data.cart.items[0]._id` → `cartItemId`.
3. `PATCH {{baseUrl}}/cart/items/{{cartItemId}}`:
   ```json
   { "quantity": 3 }
   ```
4. `POST {{baseUrl}}/cart/coupon`:
   ```json
   { "code": "SAVE20" }
   ```
5. `DELETE {{baseUrl}}/cart/coupon`
6. `DELETE {{baseUrl}}/cart/items/{{cartItemId}}`
7. `DELETE {{baseUrl}}/cart` (clears cart)

---

## Step 14: Checkout — Shipping Quote, Stock Reservation & Orders (`{{userToken}}`)

1. **Preview Shipping & Tax Quote:** `POST {{baseUrl}}/orders/shipping-quote`
   ```json
   {
     "items": [
       { "product": "{{productId}}", "variantId": "{{variantId}}", "quantity": 2 }
     ],
     "shippingAddress": { "country": "US", "state": "CA", "zip": "90001" },
     "shippingMethod": "express",
     "couponCode": "SAVE20"
   }
   ```
2. **Reserve Stock (Soft Lock):** `POST {{baseUrl}}/orders/reserve-stock`
   ```json
   {
     "items": [
       { "product": "{{productId}}", "variantId": "{{variantId}}", "quantity": 2 }
     ],
     "ttlMinutes": 15
   }
   ```
   Save `data.reservation._id` → `reservationId`.
   *(To test release directly, create an extra reservation and call `DELETE {{baseUrl}}/orders/reserve-stock/:reservationId`.)*
3. **Create Primary Order (Paid via Wallet, with Idempotency):**
   `POST {{baseUrl}}/orders` with Header `Idempotency-Key: order-postman-001`
   ```json
   {
     "items": [
       { "product": "{{productId}}", "variantId": "{{variantId}}", "quantity": 2 }
     ],
     "shippingAddress": {
       "street": "742 Evergreen Terrace",
       "city": "Los Angeles",
       "state": "CA",
       "zip": "90001",
       "country": "US",
       "phone": "+1-555-0199"
     },
     "paymentMethod": "wallet",
     "shippingMethod": "express",
     "couponCode": "SAVE20",
     "giftCardCode": "{{giftCardCode}}",
     "reservationId": "{{reservationId}}",
     "notes": "Leave at front porch"
   }
   ```
   Save `data.order._id` → `orderId`.
   *(Tip: Send the exact same request + `Idempotency-Key` a second time to verify idempotent replay without creating a duplicate order!)*
4. **Create a Second `cod` Order (for Cancellation & Card/Refund tests):**
   `POST {{baseUrl}}/orders` with Header `Idempotency-Key: order-postman-cod-002`
   ```json
   {
     "items": [{ "product": "{{productId}}", "quantity": 1 }],
     "shippingAddress": {
       "street": "742 Evergreen Terrace",
       "city": "Los Angeles",
       "state": "CA",
       "zip": "90001",
       "country": "US",
       "phone": "+1-555-0199"
     },
     "paymentMethod": "cod",
     "shippingMethod": "standard"
   }
   ```
   Save `data.order._id` → `codOrderId`.
5. **Customer Order Reads & Invoice:**
   - `GET {{baseUrl}}/orders/my-orders?page=1&limit=10`
   - `GET {{baseUrl}}/orders/{{orderId}}`
   - `GET {{baseUrl}}/orders/{{orderId}}/invoice` *(downloads HTML/printable invoice)*

---

## Step 15: Payments & Stripe Webhooks

1. **Create Stripe PaymentIntent (`{{userToken}}`):**
   Create a `card` order first (using `paymentMethod: "card"` in Step 14), or test on an unpaid non-wallet order ID:
   `POST {{baseUrl}}/payments/create-intent` with Header `Idempotency-Key: pay-intent-001`
   ```json
   { "orderId": "{{cardOrderId}}" }
   ```
   Save `data.paymentIntentId` → `paymentIntentId`.
2. **Stripe Webhook (`POST {{baseUrl}}/payments/webhook`):**
   > Do **not** test manually in Postman without a valid `Stripe-Signature` HMAC header. Use the Stripe CLI locally:
   ```powershell
   stripe listen --forward-to localhost:5000/api/v1/payments/webhook
   stripe trigger payment_intent.succeeded
   ```
3. **Admin Manual Stripe Refund (`{{adminToken}}`):**
   *(Only works on an order where `isPaid: true` and `paymentResult.id` exists from Stripe.)*
   `POST {{baseUrl}}/payments/refund/{{cardOrderId}}`
   ```json
   { "amount": 10.00, "reason": "Partial goodwill refund" }
   ```

---

## Step 16: Order Fulfillment & Marketplace Sub-Orders

### 16.1 Admin Order Fulfillment (`{{adminToken}}`)
Order status transitions follow: `pending` → `processing` → `shipped` → `delivered`.

1. `GET {{baseUrl}}/orders/admin/all?page=1&limit=20`
2. Advance `{{orderId}}` step-by-step via `PATCH {{baseUrl}}/orders/admin/{{orderId}}/status`:
   - If currently `pending`, send `{ "status": "processing" }`
   - Next send `{ "status": "shipped" }` (or jump via tracking below)
3. Add Tracking Number (`autoShip: true` advances to `shipped`):
   `PATCH {{baseUrl}}/orders/admin/{{orderId}}/tracking`
   ```json
   { "trackingNumber": "1Z999AA10123456784", "autoShip": true }
   ```
4. Append Tracking Timeline Event:
   `POST {{baseUrl}}/orders/admin/{{orderId}}/tracking-events`
   ```json
   {
     "status": "Out for Delivery",
     "location": "Los Angeles Distribution Hub",
     "description": "Loaded onto local delivery vehicle"
   }
   ```
5. Mark Delivered (unlocks Returns & Verified Reviews!):
   `PATCH {{baseUrl}}/orders/admin/{{orderId}}/status`
   ```json
   { "status": "delivered" }
   ```

### 16.2 Seller Sub-Orders & Payouts (`{{sellerToken}}` + `{{adminToken}}`)
1. **Seller Lists Sub-Orders (`{{sellerToken}}`):** `GET {{baseUrl}}/sellers/me/orders`
   Save `data[0]._id` → `subOrderId`.
2. `GET {{baseUrl}}/sellers/me/orders/{{subOrderId}}`
3. `PATCH {{baseUrl}}/sellers/me/orders/{{subOrderId}}/status`:
   ```json
   {
     "status": "delivered",
     "trackingNumber": "SELLER-TRK-99881",
     "location": "Warehouse A",
     "description": "Delivered by vendor courier"
   }
   ```
4. **Seller Analytics (`{{sellerToken}}`):** `GET {{baseUrl}}/sellers/me/analytics`
5. **Seller Requests Payout (`{{sellerToken}}`):** `POST {{baseUrl}}/sellers/me/payouts`
   ```json
   {
     "amount": 50.00,
     "destination": "wallet",
     "notes": "Weekly marketplace settlement"
   }
   ```
   Save `data.payout._id` → `payoutId`.
6. `GET {{baseUrl}}/sellers/me/payouts`
7. **Admin Lists & Processes Payout (`{{adminToken}}`):**
   - `GET {{baseUrl}}/sellers/admin/payouts`
   - `PATCH {{baseUrl}}/sellers/admin/payouts/{{payoutId}}`
     ```json
     { "action": "approve", "adminNote": "Verified and settled" }
     ```

---

## Step 17: Reviews (Run After Order Delivery)

1. **Create Review (`{{userToken}}`):**
   `POST {{baseUrl}}/products/{{productId}}/reviews` *(JSON or `form-data` with up to 3 `images`)*
   ```json
   {
     "rating": 5,
     "title": "Works seamlessly and saves energy",
     "comment": "Setup took less than 15 minutes and the mobile app works reliably every day."
   }
   ```
   Save `data.review._id` → `reviewId`.
2. **List Product Reviews (Public):** `GET {{baseUrl}}/products/{{productId}}/reviews?sort=newest`
3. **List All Reviews (Public/Admin):** `GET {{baseUrl}}/reviews`
4. **Update Review (`{{userToken}}`):** `PATCH {{baseUrl}}/reviews/{{reviewId}}`
   ```json
   { "rating": 4, "comment": "Great overall, minor app notification delay occasionally." }
   ```
5. **Toggle Helpful Like (`{{userToken}}`):** `POST {{baseUrl}}/reviews/{{reviewId}}/like`
6. **Delete Review (`{{userToken}}` or `{{adminToken}}`):** `DELETE {{baseUrl}}/reviews/{{reviewId}}`

---

## Step 18: Order Cancellation & Returns / Refunds (RMA)

### 18.1 Cancel Pending COD Order (`{{userToken}}`)
`PATCH {{baseUrl}}/orders/{{codOrderId}}/cancel`
```json
{ "reason": "Ordered wrong variant by mistake" }
```

### 18.2 Return & Refund Lifecycle on Delivered Order (`{{orderId}}`)
1. **Customer Requests Return (`{{userToken}}`):**
   `POST {{baseUrl}}/orders/{{orderId}}/returns`
   ```json
   {
     "items": [
       { "productId": "{{productId}}", "quantity": 1, "reason": "changed_mind" }
     ],
     "customerNote": "Returning one extra unit unopened"
   }
   ```
   Save `data.return._id` → `returnId`.
2. **List & View Returns:**
   - `GET {{baseUrl}}/returns` (`{{userToken}}` or `{{adminToken}}`)
   - `GET {{baseUrl}}/returns/{{returnId}}`
3. **Admin Approves / Marks Items Received (`{{adminToken}}`):**
   `PATCH {{baseUrl}}/returns/{{returnId}}/status`
   ```json
   { "status": "items_received", "adminNote": "Unit inspected in good condition" }
   ```
   *(Allowed statuses: `approved`, `rejected`, `items_received`, `cancelled`.)*
4. **Admin Processes Refund & Restores Stock (`{{adminToken}}`):**
   `POST {{baseUrl}}/returns/{{returnId}}/refund`
   ```json
   { "refundTo": "wallet", "adminNote": "Refunded to customer store credit" }
   ```

---

## Step 19: Auto-Reorder Subscriptions (`{{userToken}}`)

Requires `subscriptions` feature flag enabled (done in Step 5) and wallet funds (done in Step 12).

1. **Create Subscription:** `POST {{baseUrl}}/subscriptions`
   ```json
   {
     "items": [
       { "product": "{{productId}}", "variantId": "{{variantId}}", "quantity": 1 }
     ],
     "shippingAddress": {
       "street": "742 Evergreen Terrace",
       "city": "Los Angeles",
       "state": "CA",
       "zip": "90001",
       "country": "US",
       "phone": "+1-555-0199"
     },
     "shippingMethod": "standard",
     "paymentMethod": "wallet",
     "interval": "monthly"
   }
   ```
   Save `data.subscription._id` → `subscriptionId`.
   *(Intervals: `weekly`, `biweekly`, `monthly`; Payment methods: `wallet`, `cod`.)*
2. **List My Subscriptions:** `GET {{baseUrl}}/subscriptions`
3. **Update Subscription (Pause / Change Interval):**
   `PATCH {{baseUrl}}/subscriptions/{{subscriptionId}}`
   ```json
   { "interval": "biweekly", "status": "active" }
   ```
4. **Trigger Immediate Renewal Order:** `POST {{baseUrl}}/subscriptions/{{subscriptionId}}/run-now`
5. **Test Feature Flag Gate (`503`):** Disable `subscriptions` via `PUT /feature-flags/subscriptions` (`{ "enabled": false }`), call `POST /subscriptions/:id/run-now` → confirm `503 Service Unavailable`, then re-enable it.
6. **Cancel Subscription:** `DELETE {{baseUrl}}/subscriptions/{{subscriptionId}}`

---

## Step 20: Notifications & Support Tickets

### 20.1 Notifications (`{{userToken}}`)
*(Order, return, and wallet actions above automatically generate in-app notifications.)*
1. `GET {{baseUrl}}/notifications?page=1&limit=20` → Save `data[0]._id` → `notificationId`.
2. `GET {{baseUrl}}/notifications/unread-count`
3. `PATCH {{baseUrl}}/notifications/{{notificationId}}/read`
4. `PATCH {{baseUrl}}/notifications/read-all`
5. `GET {{baseUrl}}/notifications/preferences`
6. `PATCH {{baseUrl}}/notifications/preferences`
   ```json
   { "inApp": true, "email": true, "orderUpdates": true, "promotions": false, "stockAlerts": true }
   ```
7. **Legacy User Aliases:**
   - `GET {{baseUrl}}/users/me/notifications`
   - `PATCH {{baseUrl}}/users/me/notifications/read-all`
8. `DELETE {{baseUrl}}/notifications/{{notificationId}}`
9. `DELETE {{baseUrl}}/notifications` *(clears all read notifications)*

### 20.2 Support Tickets & Disputes
1. **Customer Opens Ticket (`{{userToken}}`):** `POST {{baseUrl}}/tickets`
   ```json
   {
     "orderId": "{{orderId}}",
     "category": "shipping",
     "priority": "high",
     "subject": "Courier left package outside gate",
     "message": "Please ask the carrier to ring the bell on future deliveries."
   }
   ```
   Save `data.ticket._id` → `ticketId`.
2. **List & View Tickets (`{{userToken}}` / `{{adminToken}}`):**
   - `GET {{baseUrl}}/tickets?status=open`
   - `GET {{baseUrl}}/tickets/{{ticketId}}`
3. **Admin Replies (`{{adminToken}}`):** `POST {{baseUrl}}/tickets/{{ticketId}}/messages`
   ```json
   { "message": "We have noted delivery instructions on your order and contacted the carrier." }
   ```
4. **Admin Updates Ticket Status (`{{adminToken}}`):** `PATCH {{baseUrl}}/tickets/{{ticketId}}/status`
   ```json
   {
     "status": "resolved",
     "priority": "medium",
     "resolutionNote": "Carrier notified and customer updated."
   }
   ```

---

## Step 21: Webhooks, Audit Logs, Analytics & Bull Board

### 21.1 Outbound Webhooks (`{{adminToken}}` or `{{userToken}}`)
1. `POST {{baseUrl}}/webhooks`:
   ```json
   {
     "url": "https://webhook.site/00000000-0000-0000-0000-000000000000",
     "events": ["order.created", "order.paid", "return.requested"],
     "description": "Order & return events listener"
   }
   ```
   Save `data._id` → `webhookId`.
2. `GET {{baseUrl}}/webhooks?page=1&limit=10`
3. `GET {{baseUrl}}/webhooks/{{webhookId}}`
4. `PATCH {{baseUrl}}/webhooks/{{webhookId}}` → `{ "isActive": true }`
5. `POST {{baseUrl}}/webhooks/{{webhookId}}/test` *(fires a signed test `webhook.test` payload)*
6. `DELETE {{baseUrl}}/webhooks/{{webhookId}}`

### 21.2 Audit Logs (`{{adminToken}}`)
1. `GET {{baseUrl}}/audit-logs?page=1&limit=20` → Save `data[0]._id` → `auditLogId`.
2. `GET {{baseUrl}}/audit-logs/{{auditLogId}}`

### 21.3 Analytics (`{{adminToken}}`)
| # | Method | URL | Purpose |
| :-: | :--- | :--- | :--- |
| 21.3a | `GET` | `{{baseUrl}}/analytics/dashboard` | Revenue, orders, users, products KPIs |
| 21.3b | `GET` | `{{baseUrl}}/analytics/revenue?period=daily` | Daily/weekly/monthly revenue series |
| 21.3c | `GET` | `{{baseUrl}}/analytics/top-products?limit=10` | Top-selling products |
| 21.3d | `GET` | `{{baseUrl}}/analytics/top-categories` | Revenue & units per category |
| 21.3e | `GET` | `{{baseUrl}}/analytics/user-growth` | Customer signups over time |
| 21.3f | `GET` | `{{baseUrl}}/analytics/funnel` | Views → Cart → Checkout → Paid funnel |
| 21.3g | `GET` | `{{baseUrl}}/analytics/cohorts` | Monthly retention cohort matrix |

### 21.4 Bull Board Queue Dashboard (Browser)
Open in your browser:
`http://localhost:5000/admin/queues?token={{adminToken}}`

---

## Step 22: Destructive & Cleanup Endpoints (Run Last!)

Run these only at the very end because they deactivate/delete test records and revoke tokens.

### 22.1 GDPR Privacy & Account Erasure (Disposable User `{{tempUserToken}}`)
1. `GET {{baseUrl}}/users/me/export-data` (`{{tempUserToken}}`) → Portable JSON export of profile, orders, reviews, wallet, etc.
2. `POST {{baseUrl}}/users/me/erase` (`{{tempUserToken}}`) → Anonymizes PII (`email`, `name`, `addresses`) and revokes sessions.
   *(Or test soft deactivation on another throwaway user with `DELETE {{baseUrl}}/users/me`.)*

### 22.2 Resource Deletion Cleanup (`{{adminToken}}`)
1. `DELETE {{baseUrl}}/bundles/{{bundleId}}`
2. `DELETE {{baseUrl}}/flash-sales/{{flashSaleId}}`
3. `DELETE {{baseUrl}}/coupons/{{couponId}}`
4. `DELETE {{baseUrl}}/products/{{productId}}`
5. `DELETE {{baseUrl}}/categories/{{categoryId}}`
6. `DELETE {{baseUrl}}/tax-rules/{{taxRuleId}}`
7. `DELETE {{baseUrl}}/feature-flags/subscriptions`
8. `DELETE {{baseUrl}}/users/{{disposableUserId}}` *(Admin hard/soft delete)*

### 22.3 Revoke Sessions & Logout (`{{userToken}}`)
1. `DELETE {{baseUrl}}/auth/sessions` *(or `?keepCurrent=true`)*
2. `POST {{baseUrl}}/auth/logout`

---

## Optional: Verify Real-Time WebSockets in Postman
Postman supports **WebSocket** requests (`New → Socket.IO`):
1. Connect to `http://localhost:5000` (Socket.IO v4).
2. Under **Settings / Auth / Query or Extra Headers**, pass `auth: { token: "<userToken>" }` (or `Authorization: Bearer <userToken>`).
3. Listen on `notification`, `order:statusUpdated`, and `stock:alert` events while triggering Steps **16**, **18**, or **20** in parallel tabs!
