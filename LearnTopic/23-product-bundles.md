# 22. Flash Sales (`/flash-sales`)

## 1. Core Concept & Problem Solved

Limited-time flash sales ("50% off for the next 2 hours, max 2 per user, first 100 units") face heavy concurrency spikes. Without atomic quota guards, 200 users buying the last 5 units will oversell the promotion:
- **Time-Window Filtering**: Queries only campaigns where `isActive: true` and `startsAt <= now < endsAt`.
- **Redis Cache (`60s`) + Write Invalidation**: Public `GET /flash-sales/active` caches active deals under `flash_sales:active` and immediately invalidates when quotas are consumed or updated.
- **Per-User Limit Across Orders**: Sums non-cancelled quantities bought by the user since `sale.startsAt` before allowing checkout.
- **Atomic Total Quota Increment**: Uses `FlashSale.findOneAndUpdate({ items: { $elemMatch: { product, soldCount: { $lte: totalQuota - qty } } } }, { $inc: { 'items.$.soldCount': qty } })` so global sale stock never overshoots.

---

## 2. Flash Sale Price Lookup & Quota Consumption

```mermaid
flowchart TD
  Browse["GET /api/v1/flash-sales/active"] --> Cache["Redis remember('flash_sales:active', 60s)"]
  Cache --> DB["FlashSale.find({ isActive: true, startsAt <= now < endsAt })"]

  Checkout["order.controller.createOrder()"] --> Preview["getActiveSalePriceMap(productIds)"]
  Preview --> Lower{"salePrice < item base price?"}
  Lower -->|Yes| CheckUser["Sum user's non-cancelled qty since startsAt <= maxQuantityPerUser"]
  CheckUser --> Atomic["FlashSale.findOneAndUpdate($elemMatch soldCount <= totalQuota - qty, $inc soldCount)"]
  Atomic -->|Null| SoldOut["400 Flash sale quota exhausted"]
  Atomic -->|Updated| Apply["Override item.price & subtotal + invalidate cache"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/flashSale.routes.js](../src/routes/flashSale.routes.js))
- Public `GET /api/v1/flash-sales/active`.
- Admin CRUD (`GET/POST /`, `PATCH/DELETE /:id`) protected by `protect` + `authorize('admin', 'super-admin')`.

### Service ([src/services/flashSale.service.js](../src/services/flashSale.service.js))
- **`getActiveSalePriceMap(productIds)`** ([lines 37-74](../src/services/flashSale.service.js#L37-L74)): Scans active sales, filters out items where `soldCount >= totalQuota`, and picks the lowest `salePrice` if a product appears in multiple overlapping sales.
- **`applyAndConsumeFlashSales(orderItems, userId, session)`** ([lines 80-151](../src/services/flashSale.service.js#L80-L151)):
  1. Verifies `priorQty + item.quantity <= saleInfo.maxQuantityPerUser` across all non-cancelled orders placed since `startsAt`.
  2. Executes the atomic conditional `$inc` on `'items.$.soldCount'` inside the checkout `session`.
  3. Overrides `item.price` and `item.subtotal` and invalidates `flash_sales:active`.

---

## 4. Data Model

- **[src/models/FlashSale.js](../src/models/FlashSale.js)** stores campaign name, `startsAt`, `endsAt`, `isActive`, and `items[]` (`product`, `salePrice`, `maxQuantityPerUser`, `totalQuota`, `soldCount`).

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 21 - Loyalty Rewards](./21-loyalty-rewards.md) | [Next: 23 - Product Bundles](./23-product-bundles.md)
