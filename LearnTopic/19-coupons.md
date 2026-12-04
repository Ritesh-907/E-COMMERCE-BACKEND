# 19. Coupons (`/coupons`)

## 1. Core Concept & Problem Solved

Promotional codes must enforce complex eligibility rules (start/expiry windows, minimum order subtotals, percentage caps, global usage limits, and per-user limits) without throwing uncaught exceptions when a shopper enters a typo or expired code:
- **Structured Result Pattern**: `validateAndApplyCoupon` returns `{ valid: true/false, discountAmount, reason }` instead of throwing, so callers (Cart and Order Checkout) can show clear reasons.
- **Model-Level Enforcement**: `Coupon.isValid(userId, orderTotal)` and `Coupon.calculateDiscount(orderTotal)` keep domain math inside [Coupon.js](../src/models/Coupon.js).
- **Atomic Usage Recording**: `markCouponUsed` atomically increments `usedCount` and appends `userId` to `usedBy`.

---

## 2. Coupon Validation & Checkout Flow

```mermaid
flowchart TD
  Input["POST /coupons/validate or Checkout { code }"] --> Norm["Normalize: code.trim().toUpperCase()"]
  Norm --> Find["Coupon.findOne({ code })"]
  Find -->|Not found| Invalid["{ valid: false, reason: 'Coupon code not found.' }"]
  Find -->|Found| Rules["coupon.isValid(userId, orderTotal)"]
  Rules -->|"Active, dates, minOrderValue, usageLimit, userLimit"| Calc["coupon.calculateDiscount(orderTotal)"]
  Calc -->|"Percentage capped by maxDiscount, or Fixed"| Valid["{ valid: true, discountAmount, coupon }"]
  Valid -->|"On Order Create"| Mark["markCouponUsed(couponId, userId) -> $inc usedCount + $push usedBy"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/coupon.routes.js](../src/routes/coupon.routes.js))
- **Route Ordering**: `POST /validate` (any authenticated user) and `GET /stats` (admin) are registered **before** `/:id` so Express never treats `'validate'` or `'stats'` as a coupon ObjectId.
- Admin CRUD routes (`GET /`, `POST /`, `GET/PATCH/DELETE /:id`) use `adminGuard = [protect, authorize('admin')]`.

### Service ([src/services/coupon.service.js](../src/services/coupon.service.js))
- **`validateAndApplyCoupon(code, userId, orderTotal)`** ([lines 31-65](../src/services/coupon.service.js#L31-L65)): Normalizes the code uppercase, fetches from `Coupon`, delegates validation to `coupon.isValid(userId, orderTotal)`, catches validation `AppError`s into `{ valid: false, reason }`, and computes `discountAmount` via `coupon.calculateDiscount(orderTotal)`.
- **`markCouponUsed(couponId, userId)`** ([lines 79-94](../src/services/coupon.service.js#L79-L94)): Runs `findByIdAndUpdate` with `$inc: { usedCount: 1 }` and `$push: { usedBy: userId }`.

### Data Model ([src/models/Coupon.js](../src/models/Coupon.js))
- Supports percentage (`COUPON_TYPE.PERCENTAGE`) with `maxDiscount` cap, fixed dollar discounts, `minOrderValue`, global `usageLimit`, per-user `userLimit` (checked against `usedBy`), `applicableProducts` / `applicableCategories`, and `startDate` / `expiryDate`.
- `pre('save')` normalizes `code` to uppercase trimmed string and maintains unique index `{ code: 1 }`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 18 - Multi-Vendor Marketplace](./18-multi-vendor-marketplace.md) | [Next: 20 - Gift Cards](./20-gift-cards.md)
