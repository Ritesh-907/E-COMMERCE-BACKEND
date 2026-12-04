# 14. Returns & Refunds RMA (`/returns`)

## 1. Core Concept & Problem Solved

Post-purchase returns require strict validation against original order line items, admin inspection states, accurate financial refunds (back to **Stripe card** or **Store Credit Wallet**), automatic inventory restocking, and loyalty point clawbacks so cancelled purchases don't leave free loyalty points behind.

---

## 2. RMA & Refund State Machine

```mermaid
flowchart TD
  Req["POST /orders/:orderId/returns"] --> Check["Verify ownership & status in (delivered, completed, paid, shipped)"]
  Check --> Create["Create Return (status: requested, refundAmount computed server-side)"]
  Create --> Event1["emit('return.requested')"]
  Create --> AdminStatus["PATCH /returns/:id/status -> approved / rejected / items_received"]
  AdminStatus --> Refund["POST /returns/:id/refund (admin)"]
  Refund --> Dest{"refundTo wallet or original payment?"}
  Dest -->|Wallet| CreditW["walletService.creditWallet()"]
  Dest -->|Stripe| StripeRef["paymentService.refundPayment()"]
  CreditW --> Restock["orderService.restoreStock(items) + mark refunded"]
  StripeRef --> Restock
  Restock --> Claw["loyaltyService.clawbackPointsForRefund() + emit('order.refunded')"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/return.routes.js](../src/routes/return.routes.js) & [src/routes/order.routes.js](../src/routes/order.routes.js#L118))
- Customers initiate returns on the order route: `POST /api/v1/orders/:orderId/returns`.
- `/api/v1/returns` provides `GET /` (admins see all, customers see own), `GET /:id`, admin `PATCH /:id/status`, and admin `POST /:id/refund` (`paymentLimiter` + `authorize('admin', 'super-admin')`).

### Controller ([src/controllers/return.controller.js](../src/controllers/return.controller.js))
- **`createReturn`** ([lines 27-114](../src/controllers/return.controller.js#L27-L114)):
  - Checks order status is eligible (`delivered`, `completed`, `paid`, or `shipped`).
  - Matches each requested item against `order.items`, verifies `returnQty <= orderItem.quantity`, and computes `refundAmount` server-side from the original purchase `orderItem.price`.
  - Emits `return.requested` on `eventBus`.
- **`updateReturnStatus`** ([lines 166-194](../src/controllers/return.controller.js#L166-L194)): Allows transitions to `approved`, `rejected`, `items_received`, or `cancelled`, blocking edits once status is `refunded`.
- **`processRefund`** ([lines 200-287](../src/controllers/return.controller.js#L200-L287)):
  1. Guards against double-refund (`status === 'refunded'`).
  2. Routes money either to `walletService.creditWallet` (when `refundTo === 'wallet'` or order paid by wallet) or `paymentService.refundPayment` (Stripe partial/full refund).
  3. Calls `orderService.restoreStock(returnDoc.items)` to return inventory.
  4. Calls `loyaltyService.clawbackPointsForRefund(...)` and emits `order.refunded`.

---

## 4. Data Model & Edge Cases

- **[src/models/Return.js](../src/models/Return.js)** auto-generates human-readable `returnNumber` and records `refundDestination` (`wallet` | `original_payment`), `stripeRefundId`, and `refundedAt`.
- Non-production tolerance: if Stripe keys aren't live in local `dev`, `processRefund` logs the Stripe error without crashing non-production testing, whereas in `production` it throws `502`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 13 - Payments & Stripe Webhooks](./13-payments-stripe-webhooks.md) | [Next: 15 - Notifications & Preferences](./15-notifications.md)
