# 20. Gift Cards (`/gift-cards`)

## 1. Core Concept & Problem Solved

Gift cards represent real stored monetary value, so concurrent checkout retries or double-clicks on "Redeem to Wallet" must **never** redeem more than the remaining card balance:
- **Atomic Full-Drain Redemption**: Redeeming a card into Store Credit uses `findOneAndUpdate({ isActive: true, balance: { $gt: 0 } }, { $set: { balance: 0 } })` so only the first request succeeds (`409 Conflict` for any concurrent second attempt).
- **Partial Order Deductions**: Applying a gift card at checkout atomically checks `balance >= toApply` and decrements via `$inc: { balance: -toApply }`, recording an audit trail inside `redemptions[]`.
- **Wallet-Funded Self-Service Purchasing**: Customers can buy gift cards (`$5.00` to `$1,000.00`) debited directly from their Store Wallet.

---

## 2. Redemption & Checkout Deduction Flow

```mermaid
flowchart TD
  Redeem["POST /gift-cards/redeem-to-wallet { code }"] --> Val["validateGiftCard(code) - active, not expired, balance > 0"]
  Val --> Drain["Atomic findOneAndUpdate({ balance: { $gt: 0 } }, { $set: { balance: 0 } })"]
  Drain -->|Null| Conflict["409 Already Redeemed"]
  Drain -->|Pre-update Doc| Credit["walletService.creditWallet(amount, source: GIFT_CARD)"]

  Checkout["Order Checkout with giftCardCode"] --> Apply["toApply = min(card.balance, orderRemaining)"]
  Apply --> Dec["Atomic findOneAndUpdate({ balance: { $gte: toApply } }, $inc: -toApply)"]
  Dec --> Append["Push redemption record { user, order, amount, redeemedAt }"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/giftCard.routes.js](../src/routes/giftCard.routes.js))
- Authenticated (`router.use(protect)`): `GET /my`, `GET /balance/:code`, `POST /purchase`, `POST /redeem-to-wallet`.
- Admin routes (`authorize('admin', 'super-admin')`): `GET /admin`, `POST /admin` (`auditLog('ADMIN_CREATE_GIFT_CARD')`), and `PATCH /admin/:id/deactivate`.

### Service ([src/services/giftCard.service.js](../src/services/giftCard.service.js))
- **`validateGiftCard(code)`** ([lines 15-35](../src/services/giftCard.service.js#L15-L35)): Uppercases code and rejects missing, inactive, expired, or zero-balance cards.
- **`redeemGiftCardToWallet(code, userId)`** ([lines 37-79](../src/services/giftCard.service.js#L37-L79)): Atomically sets `balance: 0` with `{ new: false }` to capture the exact pre-drain `balance`, then credits `walletService.creditWallet(...)` with `WALLET_TX_SOURCE.GIFT_CARD`.
- **`applyGiftCardToOrder({ code, userId, orderId, maxAmount, session })`** ([lines 81-127](../src/services/giftCard.service.js#L81-L127)): Applies up to `maxAmount` using conditional `{ balance: { $gte: toApply } }` inside an optional transaction `session`, leaving any unused balance on the card for future orders.
- **`purchaseGiftCard`** ([lines 129-158](../src/services/giftCard.service.js#L129-L158)): Enforces `$5.00–$1,000.00` range, debits the buyer's wallet first, and creates the `GiftCard` document.

---

## 4. Data Model

- **[src/models/GiftCard.js](../src/models/GiftCard.js)** generates unique gift card codes, tracks `initialBalance`, `balance`, `isActive`, `expiresAt`, `purchasedBy`, `recipientEmail`, and `redemptions[]`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 19 - Coupons](./19-coupons.md) | [Next: 21 - Loyalty Rewards](./21-loyalty-rewards.md)
