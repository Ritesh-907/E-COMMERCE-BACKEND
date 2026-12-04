# 24. Auto-Reorder Subscriptions (`/subscriptions`)

## 1. Core Concept & Problem Solved

Consumable products (coffee beans, skincare, supplements) benefit from automated recurring replenishment without manual re-checkout:
- **Feature-Flag Gated**: `POST /subscriptions` and `POST /subscriptions/:id/run-now` are guarded by `requireFeature('subscriptions')` so operators can enable/disable recurring orders dynamically.
- **Scheduled Hourly Cron Processing**: `subscription.job.js` queries active subscriptions where `nextRunAt <= now` and creates full `Order` + marketplace `SubOrder` records automatically.
- **Wallet Auto-Pay + Stock Rollback**: If a subscription pays by `wallet`, `executeSubscriptionRenewal` debits the wallet first and rolls back with a refund transaction if `decrementStock` fails.
- **Circuit Breaker on Repeated Failures**: After `3` consecutive renewal failures (`failureCount >= 3`), the subscription automatically flips to `paused` and notifies the user instead of failing infinitely every hour.

---

## 2. Subscription Renewal & Circuit-Breaker Flow

```mermaid
flowchart TD
  Cron["Hourly subscription.job.js -> processDueSubscriptions()"] --> Find["Find ACTIVE where nextRunAt <= now"]
  Find --> Val["Validate User active & orderService.validateStock()"]
  Val --> Pay{"paymentMethod === wallet?"}
  Pay -->|Yes| Debit["walletService.debitWallet(totalPrice)"]
  Pay -->|No| Dec["orderService.decrementStock()"]
  Debit --> Dec
  Dec -->|Stock Failed & Wallet Debited| Rollback["walletService.creditWallet() refund + throw"]
  Dec -->|Success| Create["Order.create() + marketplaceService.createSubOrdersForOrder()"]
  Create --> Advance["nextRunAt += intervalDays, runCount++, failureCount = 0"]
  Rollback --> Fail["failureCount++, notify user; if >= 3 -> status = PAUSED"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/subscription.routes.js](../src/routes/subscription.routes.js))
- Authenticated (`router.use(protect)`).
- `GET /`, `POST /` (`requireFeature('subscriptions')`), `PATCH /:id` (pause/resume/change interval), `DELETE /:id` (cancel), and `POST /:id/run-now` (manual immediate renewal trigger).

### Renewal Engine ([src/services/subscription.service.js](../src/services/subscription.service.js))
- **`INTERVAL_TO_DAYS`** ([lines 28-32](../src/services/subscription.service.js#L28-L32)): Maps `weekly -> 7`, `biweekly -> 14`, `monthly -> 30`.
- **`executeSubscriptionRenewal(subscription)`** ([lines 41-180](../src/services/subscription.service.js#L41-L180)):
  - Re-validates user active status and live product stock.
  - Pre-allocates `orderId = new mongoose.Types.ObjectId()` so `WalletTransaction.referenceId` links cleanly before `Order.create()`.
  - Creates marketplace `SubOrder`s for multi-vendor items, advances `nextRunAt`, resets `failureCount = 0`, and emits an in-app notification.
  - In `catch`: increments `failureCount`, stores `lastError`, pauses the subscription at `>= 3` consecutive failures, and notifies the customer.
- **`processDueSubscriptions({ limit = 50 })`** ([lines 185-212](../src/services/subscription.service.js#L185-L212)): Processes due subscriptions sequentially in batches and returns `{ processedCount, succeededCount, failedCount }`.

### Data Model & Job
- **[src/models/Subscription.js](../src/models/Subscription.js)** tracks `items[]`, `interval`, `intervalDays`, `status` (`active`, `paused`, `cancelled`), `nextRunAt`, `lastRunAt`, `lastOrder`, `runCount`, and `failureCount`.
- **[src/jobs/subscription.job.js](../src/jobs/subscription.job.js)** schedules hourly execution in `server.js` (skipped in `test` environment).

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 23 - Product Bundles](./23-product-bundles.md) | [Next: 25 - Bulk CSV/JSON Import & Export](./25-bulk-import-export.md)
