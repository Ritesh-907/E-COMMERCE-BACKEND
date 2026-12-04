# 13. Payments & Stripe Webhooks (`/payments`)

## 1. Core Concept & Problem Solved

Payment integrations fail catastrophically when clients dictate totals or webhooks get parsed as normal JSON before signature verification:
- **Server-Side Amount Authority**: `POST /payments/create-intent` reads `order.totalPrice` directly from MongoDB and converts dollars to cents (`Math.round(amount * 100)`) — never trusting client amounts.
- **Raw Buffer Webhook Verification**: Stripe computes an HMAC signature (`stripe-signature`) over the **exact raw bytes** of the HTTP body. In [src/app.js](../src/app.js#L87-L90), `express.raw({ type: 'application/json' })` is mounted on `/api/v1/payments/webhook` **before** `express.json()` so the signature check succeeds.
- **Fast 200 ACK + Async Fulfillment**: `handleWebhook` responds `200 { received: true }` immediately so Stripe does not time out (30s SLA) and retry, then processes order payment, marketplace sub-order activation, wallet top-ups, and email events inside `setImmediate`.

---

## 2. PaymentIntent & Webhook Sequence

```mermaid
sequenceDiagram
  actor Customer
  participant API as "payment.controller"
  participant Stripe as "Stripe API"
  participant DB as "MongoDB (Order / Wallet)"
  participant Events as "order.events & email"

  Customer->>API: POST /payments/create-intent { orderId }
  API->>DB: Load Order totalPrice & email
  API->>Stripe: paymentIntents.create(amountCents, metadata, idempotencyKey)
  Stripe-->>API: clientSecret + paymentIntentId
  API->>DB: Save paymentResult.id on Order
  API-->>Customer: clientSecret

  Customer->>Stripe: Confirm card payment
  Stripe->>API: POST /payments/webhook (raw Buffer + stripe-signature)
  API->>Stripe: constructWebhookEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)
  API-->>Stripe: 200 { received: true } (immediate ACK)
  Note over API,Events: Asynchronous processing via setImmediate
  API->>DB: Mark Order isPaid=true, orderStatus=processing (or credit Wallet)
  API->>Events: Emit order.paid -> confirmation email + notifications
```

---

## 3. Code Walkthrough

### Routes & Middleware ([src/routes/payment.routes.js](../src/routes/payment.routes.js))
- `POST /api/v1/payments/create-intent` — guarded by `paymentLimiter`, `protect`, `idempotency()`, and Joi `createIntentSchema`.
- `POST /api/v1/payments/webhook` — **unauthenticated** (Stripe calls it, signed with `STRIPE_WEBHOOK_SECRET`) and bypasses `asyncHandler`.
- `POST /api/v1/payments/refund/:orderId` — `admin`-only manual full or partial refund with `auditLog('PAYMENT_REFUND')`.

### Stripe Wrapper Service ([src/services/payment.service.js](../src/services/payment.service.js))
- Configures Stripe client (`apiVersion: '2023-10-16'`, `maxNetworkRetries: 3`, `timeout: 30_000`).
- **`createPaymentIntent`** ([lines 41-92](../src/services/payment.service.js#L41-L92)): Attaches `automatic_payment_methods: { enabled: true }`, passes `orderId`/`userId`/`orderNum`/`email_address` in `metadata`, and uses `idempotencyKey: pi_order_<orderId>` to prevent duplicate intents on retries.
- **`refundPayment`** ([lines 103-137](../src/services/payment.service.js#L103-L137)): Issues full refund (`amount` omitted) or partial refund (`Math.round(amountDollars * 100)`).
- **`constructWebhookEvent`** ([lines 152-154](../src/services/payment.service.js#L152-L154)): Wraps `stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)`.
- **`createConnectTransfer`** ([lines 187-225](../src/services/payment.service.js#L187-L225)): Transfers seller payout amounts to connected Stripe `acct_...` accounts.

### Webhook Event Switch ([src/controllers/payment.controller.js](../src/controllers/payment.controller.js#L100-L181))
1. **`payment_intent.succeeded`**:
   - If `metadata.purpose === 'wallet_topup'`, calls `walletService.creditWallet(...)` with `referenceId: data.id` (idempotent against duplicate deliveries).
   - Otherwise marks `Order` paid (`isPaid: true`, `paidAt`, `paymentStatus: 'paid'`, `orderStatus: 'processing'`), advances vendor `SubOrder`s via `marketplaceService.syncSubOrdersOnOrderPaid`, and emits `order.paid` to queue confirmation emails.
2. **`payment_intent.payment_failed`**: Sets `paymentStatus: 'failed'` and logs `last_payment_error?.message`.
3. **`charge.refunded`**: Matches `{ 'paymentResult.id': data.payment_intent }` and updates `paymentStatus: 'refunded'`.

---

## 4. Common Pitfalls & Protections

- **Why `email_address` uses `metadata`**: Stripe `PaymentIntent` objects do not automatically populate `receipt_email` unless explicitly passed or configured; `handleWebhook` copies `meta.email_address` set during `createPaymentIntent` into `order.paymentResult.email_address`.
- **Signature rejection (`400`)**: Sending parsed JSON (or forwarding webhooks without matching `STRIPE_WEBHOOK_SECRET` from `stripe listen`) fails `constructWebhookEvent`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 12 - Orders & Invoices](./12-orders-reservations-invoices.md) | [Next: 14 - Returns & Refunds (RMA)](./14-returns-rma.md)
