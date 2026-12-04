# 21. Loyalty Rewards (`/loyalty`)

## 1. Core Concept & Problem Solved

Customer retention programs reward completed purchases with points that unlock higher status tiers and convert back into spendable store credit, while protecting the business against duplicate point awards and refund abuse:
- **Delivery-Triggered Earning (`1 pt / $1`)**: Points are awarded only after order delivery (`awardPointsForOrder`), checked idempotently via `LoyaltyTransaction.exists({ referenceId, type: 'earn' })`.
- **Automatic Tier Progression**: `LoyaltyAccount.computeTier(lifetimePoints)` evaluates lifetime points (`bronze -> silver -> gold -> platinum`) without reducing tier when points are spent.
- **Store Credit Redemption (`100 pts = $1.00`)**: Atomically deducts `pointsBalance` (`{ pointsBalance: { $gte: cleanPoints } }`) and credits `walletService`.
- **Refund Clawbacks**: Returns automatically deduct proportional points via `clawbackPointsForRefund`.

---

## 2. Earn, Tier Upgrade & Redeem Flow

```mermaid
flowchart TD
  Delivered["Order Delivered (Admin or All SubOrders Delivered)"] --> Award["awardPointsForOrder(order)"]
  Award --> Idem{"Already earned for orderId?"}
  Idem -->|Yes| Skip["Return null (No double earn)"]
  Idem -->|No| Calc["points = floor(order.itemsPrice * 1)"]
  Calc --> Tier["newTier = computeTier(lifetimePoints + points)"]
  Tier --> Update["$inc pointsBalance & lifetimePoints, $set tier + create LoyaltyTransaction"]
  Update --> Notif["Notify user of points & tier"]

  Redeem["POST /loyalty/redeem { points >= 100 }"] --> Deduct["Atomic $inc pointsBalance: -points (guard: balance >= points)"]
  Deduct --> Credit["walletService.creditWallet(points / 100, LOYALTY_REDEEM)"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/loyalty.routes.js](../src/routes/loyalty.routes.js))
- Protected routes: `GET /api/v1/loyalty` (balance & tier), `GET /api/v1/loyalty/transactions`, `POST /api/v1/loyalty/redeem` (`redeemPointsSchema`).
- Admin route: `POST /api/v1/loyalty/admin/:userId/award` (`authorize('admin', 'super-admin')`).

### Service ([src/services/loyalty.service.js](../src/services/loyalty.service.js))
- **`POINTS_PER_DOLLAR = 1`** and **`POINTS_PER_REDEEM_DOLLAR = 100`** ([lines 18-19](../src/services/loyalty.service.js#L18-L19)).
- **`getOrCreateAccount(userId)`** ([lines 21-27](../src/services/loyalty.service.js#L21-L27)): Lazily upserts `{ pointsBalance: 0, lifetimePoints: 0, tier: 'bronze' }`.
- **`awardPointsForOrder(order)`** ([lines 29-75](../src/services/loyalty.service.js#L29-L75)): Ensures idempotency with `LoyaltyTransaction.exists`, upgrades `tier`, records an `'earn'` transaction, and sends an in-app promo notification.
- **`clawbackPointsForRefund`** ([lines 77-104](../src/services/loyalty.service.js#L77-L104)): Triggered by `return.controller.js`; caps deduction at `account.pointsBalance` so balances never go negative.
- **`redeemPointsToWallet(userId, points)`** ([lines 136-184](../src/services/loyalty.service.js#L136-L184)): Requires at least `100` points (`$1.00`), atomically decrements `pointsBalance`, logs `'redeem'`, and credits the user's `Wallet`.

### Tier Thresholds ([src/models/LoyaltyAccount.js](../src/models/LoyaltyAccount.js#L44-L49))
| Tier | Lifetime Points Required |
|------|--------------------------|
| `bronze` | `0 – 999` |
| `silver` | `1,000 – 4,999` |
| `gold` | `5,000 – 9,999` |
| `platinum` | `10,000+` |

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 20 - Gift Cards](./20-gift-cards.md) | [Next: 22 - Flash Sales](./22-flash-sales.md)
