# 12. Orders, Shipping Quotes, Reservations & Invoices (`/orders`)

## 1. Core Concept & Problem Solved

Checkout is the highest-risk path in any e-commerce API because network retries, concurrent buyers, pricing changes, and multi-step payments collide:
- **Zero Client-Trusted Prices**: Unit prices, wholesale `bulkPricing` tiers, flash sales, shipping quotes, regional tax, coupons, and gift cards are **always computed server-side**.
- **Request Idempotency (`Idempotency-Key`)**: Prevents duplicate orders or double charges if a mobile app retries `POST /orders` after a timeout.
- **Atomic 15-Minute Stock Reservations (`StockReservation`)**: Conditional MongoDB updates (`stock >= qty`) reserve inventory during checkout before payment completes, automatically rolling back or expiring via cron if unpaid.
- **Zero-Dependency PDF/HTML/JSON Invoices**: Generates compliant `PDF-1.4` buffers and printable HTML directly in Node.js without Puppeteer or headless Chrome.

---

## 2. Checkout, Reservation & Idempotency Flow

```mermaid
sequenceDiagram
  actor Buyer
  participant Idem as "idempotency.middleware"
  participant OrderCtrl as "order.controller"
  participant ResSvc as "reservation.service"
  participant DB as "MongoDB (Optional Transaction)"

  Buyer->>OrderCtrl: POST /orders/shipping-quote
  OrderCtrl-->>Buyer: Standard / Express / Overnight rates & ETA

  Buyer->>OrderCtrl: POST /orders/reserve-stock
  OrderCtrl->>ResSvc: reserveStock(userId, items, 15m TTL)
  ResSvc->>DB: Atomic findOneAndUpdate({ stock: { $gte: qty } }, $inc)
  ResSvc-->>Buyer: 201 Created (reservationId + expiresAt)

  Buyer->>Idem: POST /orders (Header: Idempotency-Key)
  Idem->>Idem: Lock key in Redis (fallback: IdempotencyKey collection)
  Idem->>OrderCtrl: createOrder()
  OrderCtrl->>OrderCtrl: Recompute prices, flash sales, coupons, tax
  OrderCtrl->>DB: runWithOptionalTransaction -> consumeReservation + Order.create
  OrderCtrl-->>Idem: Cache response for 24h replay protection
  Idem-->>Buyer: 201 Created (Order + SubOrders)
```

---

## 3. Code Walkthrough

### Routes & Middleware ([src/routes/order.routes.js](../src/routes/order.routes.js))
- **Route Ordering**: `/admin/all`, `/admin/:id/status`, `/admin/:id/tracking`, `/admin/:id/tracking-events`, `/shipping-quote`, `/reserve-stock`, and `/my-orders` are mounted **before** `/:id` so static segments are never parsed as an order ID.
- **`idempotency()`** ([src/middleware/idempotency.middleware.js](../src/middleware/idempotency.middleware.js)):
  - Hashes `req.body` (`SHA-256`), acquires a `processing` lock in Redis (`idem:<userId>:POST:/api/v1/orders:<key>` — falling back to `IdempotencyKey` in MongoDB), rejects concurrent duplicates (`409`), rejects key reuse with a different payload (`422`), and replays cached responses with `X-Idempotent-Replayed: true` for 24 hours.

### Pricing & Shipping ([src/services/order.service.js](../src/services/order.service.js))
- **`calculateShippingCost` & `estimateShippingDays`** ([lines 29-67](../src/services/order.service.js#L29-L67)): Differentiates domestic (`US`, `CA`) vs international zones across `standard` (free over `FREE_SHIPPING_THRESHOLD` domestically), `express`, and `overnight` tiers.
- **`buildOrderItems` & `resolveTieredUnitPrice`** ([lines 173-226](../src/services/order.service.js#L173-L226)): Resolves variant prices/SKUs and applies wholesale `bulkPricing` tiers before snapshotting item names/images/prices onto the `Order`.

### Atomic Inventory Reservations ([src/services/reservation.service.js](../src/services/reservation.service.js))
- **`reserveStock`** ([lines 67-154](../src/services/reservation.service.js#L67-L154)): Loops through items and runs atomic `Product.findOneAndUpdate({ stock: { $gte: qty } }, { $inc: { stock: -qty, reserved: qty } })` (including `$elemMatch` for variants). If item #3 lacks stock, `catch` calls `releaseReservedItems(reservedSoFar)` to undo items #1 and #2 cleanly.
- **`consumeReservation`** ([lines 187-264](../src/services/reservation.service.js#L187-L264)): Marks status `converted`, checks `resSignature === orderSignature` 1:1 (reverting to `active` on mismatch), and shifts `reserved -> sold`.
- **`releaseExpiredReservations`** ([lines 271-293](../src/services/reservation.service.js#L271-L293)): Invoked by scheduled cleanup jobs to restore expired `active` holds back to `stock`.

### Standalone vs Replica Set Transactions ([src/controllers/order.controller.js](../src/controllers/order.controller.js#L46-L64))
- `runWithOptionalTransaction(work)` starts a MongoDB `ClientSession`; if MongoDB is a standalone instance (`err.code === 20`), it transparently falls back to running `work(null)` without crashing.

### Zero-Dependency Invoice Engine ([src/services/invoice.service.js](../src/services/invoice.service.js))
- Supports JSON (`generateInvoiceData`), printable HTML (`generateInvoiceHtml`), and raw **`PDF-1.4` binary buffer generation** (`generateInvoicePdf`, building exact byte-offset `xref` tables in pure JS) via `GET /api/v1/orders/:id/invoice`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 11 - Wishlist](./11-wishlist.md) | [Next: 13 - Payments & Stripe Webhooks](./13-payments-stripe-webhooks.md)
