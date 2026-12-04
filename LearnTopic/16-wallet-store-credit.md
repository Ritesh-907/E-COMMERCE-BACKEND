# 16. Store Credit / Wallet (`/wallet`)

## 1. Core Concept & Problem Solved

Financial wallet balances cannot use naive "read balance -> subtract in JS -> write balance" code because two parallel checkout requests would both pass the balance check and cause a negative overdraft.

`wallet.service.js` guarantees financial accuracy with:
- **Conditional Atomic MongoDB Updates**: `Wallet.findOneAndUpdate({ isFrozen: false, balance: { $gte: amount } }, { $inc: { balance: -amount } })` ensures concurrency safety without needing distributed locks.
- **Immutable Double-Entry-Style Ledger (`WalletTransaction`)**: Every credit or debit appends an immutable transaction record capturing `type`, `amount`, `balanceAfter`, `source`, and `referenceId`.
- **Idempotent Stripe Top-Ups**: Deduplicates webhook replays via `{ referenceId, source }` lookup before crediting.

---

## 2. Atomic Debit & Top-Up Flow

```mermaid
flowchart TD
  Topup["POST /wallet/topup { amount }"] --> Intent["Create Stripe PaymentIntent (metadata.purpose='wallet_topup')"]
  Intent --> Webhook["Stripe Webhook: payment_intent.succeeded"]
  Webhook --> Idem{"WalletTransaction with referenceId exists?"}
  Idem -->|Yes| Noop["Return existing tx (duplicate: true)"]
  Idem -->|No| Credit["$inc balance + create WalletTransaction (CREDIT) + notify"]

  Pay["Checkout debitWallet({ userId, amount })"] --> Cond["findOneAndUpdate({ isFrozen: false, balance: { $gte: amount } }, $inc: -amount)"]
  Cond -->|Matched| Tx["Create WalletTransaction (DEBIT, balanceAfter)"]
  Cond -->|Null| Err["Check frozen vs insufficient -> 403 or 400"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/wallet.routes.js](../src/routes/wallet.routes.js))
- Customer endpoints: `GET /api/v1/wallet`, `GET /api/v1/wallet/transactions`, and `POST /api/v1/wallet/topup` (protected by `idempotency()`).
- Admin endpoints (`authorize('admin', 'super-admin')` + `auditLog`): `GET /admin/:userId`, `POST /admin/:userId/adjust`, `PATCH /admin/:userId/freeze`.

### Service ([src/services/wallet.service.js](../src/services/wallet.service.js))
- **`getOrCreateWallet`** ([lines 32-48](../src/services/wallet.service.js#L32-L48)): Uses `$setOnInsert` with `upsert: true` so wallets initialize lazily on first use with `balance: 0, currency: 'usd', isFrozen: false`.
- **`creditWallet`** ([lines 64-152](../src/services/wallet.service.js#L64-L152)):
  - Checks `{ referenceId, source }` for duplicate top-up webhooks.
  - Blocks top-ups if `wallet.isFrozen` is `true` (returns `403`).
  - Atomically increments `balance`, normalizes floating-point noise via `round2()`, writes a `WalletTransaction`, and notifies the user asynchronously.
- **`debitWallet`** ([lines 170-245](../src/services/wallet.service.js#L170-L245)):
  - Runs the conditional `findOneAndUpdate` (`isFrozen: false`, `balance: { $gte: roundedAmount }`).
  - If no document matched, distinguishes whether the wallet is frozen (`403`) or lacks funds (`400`).
  - Accepts optional MongoDB `session` so order creation transactions can roll back wallet debits cleanly if checkout fails later.

---

## 4. Data Models

- **[src/models/Wallet.js](../src/models/Wallet.js)**: One document per user (`balance`, `currency`, `isFrozen`, `lastTransactionAt`).
- **[src/models/WalletTransaction.js](../src/models/WalletTransaction.js)**: Append-only history recording `type` (`credit`/`debit`), `source` (`topup`, `order_payment`, `return_refund`, `admin_adjustment`), `balanceAfter`, `referenceId`, and `performedBy`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 15 - Notifications & Preferences](./15-notifications.md) | [Next: 17 - Back-in-Stock & Price-Drop Alerts](./17-stock-price-alerts.md)
