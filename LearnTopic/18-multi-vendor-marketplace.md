# 18. Multi-Vendor Marketplace (`/sellers`)

## 1. Core Concept & Problem Solved

When multiple independent sellers list products on one platform, a single customer checkout can contain items from Seller A, Seller B, and the Platform itself. Treating that as one monolithic order breaks vendor fulfillment and revenue splits.

The marketplace engine solves this by **splitting orders into seller-scoped `SubOrder`s**:
- Each seller gets their own `SubOrder` containing only their line items, gross subtotal, platform commission (`commissionRate`), and net vendor earnings (`sellerNetAmount`).
- Sellers manage fulfillment (`processing -> shipped -> delivered`) independently on their own `SubOrder`s, and the platform **automatically synchronizes** the customer-facing parent `Order`.
- Earnings unlock into `payoutBalance` only upon delivery, and payouts can settle via **Stripe Connect** or **Store Wallet**.

---

## 2. Multi-Vendor Order Split & Payout Flow

```mermaid
flowchart TD
  Order["Parent Order Created (Items from Seller A & B)"] --> Split["marketplaceService.createSubOrdersForOrder()"]
  Split --> SubA["SubOrder A (Seller A items, 10% fee, net 90%)"]
  Split --> SubB["SubOrder B (Seller B items, custom rate)"]
  Pay["Parent Order Paid (Stripe / Wallet / COD)"] --> SyncPaid["syncSubOrdersOnOrderPaid() -> SubOrders become 'processing'"]
  SubA --> ShipA["Seller A updates SubOrder A -> delivered"]
  ShipA --> Credit["creditSellerEarningsForSubOrder() (Atomic PENDING -> AVAILABLE)"]
  Credit --> Balance["$inc SellerProfile.payoutBalance & totalEarnings"]
  ShipA --> SyncParent["syncParentOrderFromSubOrders()"]
  SyncParent -->|"When ALL SubOrders delivered"| ParentDone["Parent Order -> DELIVERED + Award Loyalty Points"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/seller.routes.js](../src/routes/seller.routes.js))
- **Route Ordering**: `/me/*` and `/admin/*` precede public `GET /:idOrSlug` storefronts.
- **Seller Onboarding & Portal**: `POST /apply`, `GET/PATCH /me/profile`, `GET /me/orders`, `PATCH /me/orders/:subOrderId/status`, `GET/POST /me/payouts`, and `GET /me/analytics`.
- **Admin Governance**: `GET /admin/all`, `PATCH /admin/:id/verify` (`auditLog('ADMIN_VERIFY_SELLER')`), `GET /admin/payouts`, and `PATCH /admin/payouts/:payoutId` (`auditLog('ADMIN_PROCESS_PAYOUT')`).

### Marketplace Engine ([src/services/marketplace.service.js](../src/services/marketplace.service.js))
- **`createSubOrdersForOrder`** ([lines 43-118](../src/services/marketplace.service.js#L43-L118)): Groups `order.items` by `item.seller` (ignoring platform-owned items where `seller == null`), reads each vendor's `SellerProfile.commissionRate` (default `DEFAULT_PLATFORM_COMMISSION_RATE = 0.10`), calculates `commissionAmount` and `sellerNetAmount`, and inserts `SubOrder` documents inside the checkout session.
- **`creditSellerEarningsForSubOrder`** ([lines 164-198](../src/services/marketplace.service.js#L164-L198)): Uses an atomic state transition `findOneAndUpdate({ _id, payoutStatus: 'pending' }, { $set: { payoutStatus: 'available' } })` so seller earnings can never be credited twice for the same delivery.
- **`syncParentOrderFromSubOrders`** ([lines 203-245](../src/services/marketplace.service.js#L203-L245)): Advances parent `Order` to `shipped` once all sibling `SubOrder`s have dispatched, and to `delivered` (triggering `loyaltyService.awardPointsForOrder`) once all are delivered.
- **`processSellerPayout`** ([lines 400-488](../src/services/marketplace.service.js#L400-L488)):
  - **Reject**: Restores `payout.amount` back to `SellerProfile.payoutBalance` and notifies the seller.
  - **Approve (`STRIPE_CONNECT`)**: Calls `paymentService.createConnectTransfer(...)` (with dev mock ID fallback when not in production).
  - **Approve (`WALLET`)**: Credits the seller's store wallet via `walletService.creditWallet(...)`.
- **`getSellerAnalytics`** ([lines 493-567](../src/services/marketplace.service.js#L493-L567)): Runs parallel MongoDB aggregations for gross revenue, platform fees, net earnings, fulfillment status breakdown, top 5 selling products, and low-stock alerts.

---

## 4. Data Models

- **[src/models/SellerProfile.js](../src/models/SellerProfile.js)**: `storeName`, `slug`, `verificationStatus`, `commissionRate`, `stripeAccountId`, `payoutBalance`, `totalEarnings`, `totalPaidOut`.
- **[src/models/SubOrder.js](../src/models/SubOrder.js)**: Vendor-scoped order slice linking `parentOrder`, `seller`, `buyer`, commission figures, `fulfillmentStatus`, and `payoutStatus`.
- **[src/models/SellerPayout.js](../src/models/SellerPayout.js)**: Withdrawal requests (`payoutNumber`, `destination`, `status`, `stripeTransferId`, `processedBy`).

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 17 - Stock & Price Alerts](./17-stock-price-alerts.md) | [Next: 19 - Coupons](./19-coupons.md)
