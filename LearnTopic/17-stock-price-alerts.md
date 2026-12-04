# 17. Back-in-Stock & Price-Drop Alerts (`/alerts`)

## 1. Core Concept & Problem Solved

When an item is out of stock or above a shopper's budget, **Product Alerts** let customers subscribe for automated triggers instead of manually refreshing product pages:
- **Back-in-Stock Alerts**: Only allowed when current stock (or variant stock) is `0`; fires automatically when stock is replenished via `product.backInStock` events.
- **Price-Drop Alerts**: Supports an optional `targetPrice` threshold (must be strictly lower than current price); fires when a product update drops the price via `product.priceDropped`.
- **Deduplicated Multi-Channel Delivery**: Merges `Wishlist` watchers and `ProductAlert` subscribers into a single `recipientMap` so no user receives duplicate alerts for the same update.

---

## 2. Subscription & Event Trigger Flow

```mermaid
flowchart TD
  Sub["POST /api/v1/alerts { productId, variantId, alertType, targetPrice }"] --> Check{"Valid Product/Variant state?"}
  Check -->|"BACK_IN_STOCK & stock > 0"| Err1["400 Already in stock"]
  Check -->|"PRICE_DROP & target >= current"| Err2["400 Target must be lower"]
  Check -->|Valid| Upsert["Upsert ProductAlert (user, product, variantId, alertType)"]

  Update["Admin/Seller updates Product stock or price"] --> Emit["emit product.backInStock / product.priceDropped"]
  Emit --> Dispatch["dispatchProductSubscribers() in product.events.js"]
  Dispatch --> Filter["Match active alerts (check targetPrice <= newPrice)"]
  Filter --> Dedupe["Merge Wishlist + Alert users in Map"]
  Dedupe --> Send["Send In-App Notification + Queue Email + deactivate triggered alerts"]
```

---

## 3. Code Walkthrough

### Routes & Controller ([src/routes/alert.routes.js](../src/routes/alert.routes.js), [src/controllers/alert.controller.js](../src/controllers/alert.controller.js))
- Authenticated (`router.use(protect)`).
- **`getMyAlerts`** ([lines 25-49](../src/controllers/alert.controller.js#L25-L49)): Paginates active (or `?isActive=false`) subscriptions with populated product/variant pricing and stock.
- **`subscribeAlert`** ([lines 55-108](../src/controllers/alert.controller.js#L55-L108)): Validates variant existence if `variantId` is passed, prevents redundant `BACK_IN_STOCK` alerts for stocked items, validates `targetPrice < currentPrice`, and upserts `{ user, product, variantId, alertType }` (reactivating if previously triggered).
- **`deleteAlert`** ([lines 114-129](../src/controllers/alert.controller.js#L114-L129)): Scopes deletion to `{ _id, user: req.user._id }`.

### Event-Driven Dispatch & Inventory Cron
- **[src/events/product.events.js](../src/events/product.events.js)** (`dispatchProductSubscribers`): Queries both `Wishlist` and matching `ProductAlert` records, applies `targetPrice` filtering for price drops, deduplicates recipients, sends real-time Socket/in-app notifications, queues alert emails, and marks triggered alerts inactive so they don't spam repeatedly.
- **[src/jobs/inventory.job.js](../src/jobs/inventory.job.js)**: Runs daily at 09:00 UTC (`checkLowStock`), notifies admins of low-stock items (`<= LOW_STOCK_THRESHOLD`), and auto-unpublishes completely out-of-stock products (`stock === 0`).

---

## 4. Data Model

- **[src/models/ProductAlert.js](../src/models/ProductAlert.js)** stores `user`, `product`, `variantId`, `alertType`, `targetPrice`, `priceAtSubscribe`, `isActive`, and `triggeredAt`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 16 - Store Credit / Wallet](./16-wallet-store-credit.md) | [Next: 18 - Multi-Vendor Marketplace](./18-multi-vendor-marketplace.md)
