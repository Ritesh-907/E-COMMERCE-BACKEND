# LearnTopic — Complete Backend Architecture & Feature Guides

Welcome to the **LearnTopic** knowledge base for this e-commerce backend. Each guide explains **what the feature solves**, **how requests flow under the hood** (with Mermaid diagrams), **which exact source files and models power it**, and **how edge cases, concurrency, and security are handled**.

[Back to Main README](../README.md)

---

## Learning Tracks

### Track 1: Core Infrastructure, Auth & Identity (`01`–`05`)
| # | Topic | Key Concepts Covered | Guide |
|---|-------|----------------------|-------|
| 01 | Health, Probes & Metrics | Liveness vs readiness, Mongo/Redis latency pings, Prometheus histograms, Bull Board | [01-health-probes-metrics.md](./01-health-probes-metrics.md) |
| 02 | Authentication & Sessions | JWT access tokens, SHA-256 hashed refresh token rotation, device fingerprinting, OAuth 2.0 | [02-auth-sessions.md](./02-auth-sessions.md) |
| 03 | Multi-Factor Authentication | Offline TOTP (RFC 6238), `otpauth://` QR codes, `window: 1` clock drift, SHA-256 backup codes | [03-mfa-totp.md](./03-mfa-totp.md) |
| 04 | Scoped Machine API Keys | `ak_live_` / `ak_test_` generation, SHA-256 storage, IP allowlists, key rotation | [04-api-keys.md](./04-api-keys.md) |
| 05 | Users, Addresses & GDPR Privacy | Profile/avatar management, default address logic, portable JSON export, PII anonymization | [05-users-gdpr-privacy.md](./05-users-gdpr-privacy.md) |

### Track 2: Catalog, Discovery & Shopping (`06`–`11`)
| # | Topic | Key Concepts Covered | Guide |
|---|-------|----------------------|-------|
| 06 | Products, Variants & Discovery | Multi-SKU variants, wholesale pricing, `$facet` search, autocomplete cache, co-purchase graph | [06-products-discovery.md](./06-products-discovery.md) |
| 07 | Product Q&A | Nested `/products/:productId/questions`, seller/admin answers, helpful upvoting | [07-product-qa.md](./07-product-qa.md) |
| 08 | Reviews & Verified Purchases | Verified buyer badge check, aggregate rating recalculation, seller replies | [08-reviews.md](./08-reviews.md) |
| 09 | Categories & Translations | Hierarchical parent/child category tree, slugging, `?lang=` i18n localization | [09-categories.md](./09-categories.md) |
| 10 | Shopping Cart & Sync | Server-side cart items, variant SKU matching, bulk merge/sync, stock checks | [10-shopping-cart.md](./10-shopping-cart.md) |
| 11 | Wishlist | One-doc-per-user saved items, `$addToSet` / `$pull` idempotent toggles | [11-wishlist.md](./11-wishlist.md) |

### Track 3: Orders, Payments, Returns & Post-Order (`12`–`18`)
| # | Topic | Key Concepts Covered | Guide |
|---|-------|----------------------|-------|
| 12 | Orders, Reservations & Invoices | `Idempotency-Key`, 15-min atomic `StockReservation`, shipping quotes, PDF/HTML invoices | [12-orders-reservations-invoices.md](./12-orders-reservations-invoices.md) |
| 13 | Payments & Stripe Webhooks | `express.raw` signature verification, PaymentIntents, idempotent webhook fulfillment, refunds | [13-payments-stripe-webhooks.md](./13-payments-stripe-webhooks.md) |
| 14 | Returns & Refunds (RMA) | Return window validation, admin inspection workflow, stock restock, wallet/Stripe refund | [14-returns-rma.md](./14-returns-rma.md) |
| 15 | Notifications & Preferences | Multi-channel in-app + email dispatch, Socket.IO live push, per-category opt-outs | [15-notifications.md](./15-notifications.md) |
| 16 | Store Credit / Wallet | Atomic balance ledger (`WalletTransaction`), top-up, freeze, checkout debit, refunds | [16-wallet-store-credit.md](./16-wallet-store-credit.md) |
| 17 | Back-in-Stock & Price-Drop Alerts | Trigger conditions, unique alert deduplication, event/cron evaluation | [17-stock-price-alerts.md](./17-stock-price-alerts.md) |
| 18 | Multi-Vendor Marketplace | Seller KYC onboarding, automatic `SubOrder` splitting, commission ledger, payouts | [18-multi-vendor-marketplace.md](./18-multi-vendor-marketplace.md) |

### Track 4: Promotions, Loyalty & Recurring Commerce (`19`–`24`)
| # | Topic | Key Concepts Covered | Guide |
|---|-------|----------------------|-------|
| 19 | Coupons & Discount Rules | Percentage/fixed caps, usage limits, min order value, atomic usage increment | [19-coupons.md](./19-coupons.md) |
| 20 | Gift Cards | Cryptographic code hashing, partial redemptions, balance checks, expiry rules | [20-gift-cards.md](./20-gift-cards.md) |
| 21 | Loyalty Rewards & Tiers | Earn/redeem point ledger, tier progression (`bronze` -> `platinum`), checkout discount | [21-loyalty-rewards.md](./21-loyalty-rewards.md) |
| 22 | Flash Sales & Quotas | Time-windowed deals, atomic per-user + total sold quota enforcement | [22-flash-sales.md](./22-flash-sales.md) |
| 23 | Product Bundles | Curated multi-product kits, bundle pricing savings, component stock validation | [23-product-bundles.md](./23-product-bundles.md) |
| 24 | Auto-Reorder Subscriptions | Interval scheduling (`nextOrderDate`), pause/resume/cancel, Bull/cron renewal engine | [24-subscriptions.md](./24-subscriptions.md) |

### Track 5: Operations, Localization & Observability (`25`–`32`)
| # | Topic | Key Concepts Covered | Guide |
|---|-------|----------------------|-------|
| 25 | Bulk CSV/JSON Import & Export | 2 MB route parser, streaming CSV/JSON catalog import, row error reporting, exports | [25-bulk-import-export.md](./25-bulk-import-export.md) |
| 26 | Feature Flags | Runtime toggles, percentage rollouts, role/user targeting, `requireFeature` middleware | [26-feature-flags.md](./26-feature-flags.md) |
| 27 | Multi-Currency & Live Rates | Free `open.er-api.com` + `frankfurter.app` sync, Redis + Mongo cache, conversion middleware | [27-multi-currency.md](./27-multi-currency.md) |
| 28 | Regional Tax Rules | Country/state VAT & sales tax hierarchy, shipping taxability, priority resolution | [28-regional-tax-rules.md](./28-regional-tax-rules.md) |
| 29 | Support Tickets & Disputes | Order-linked ticket threads, internal admin notes, status lifecycle | [29-support-tickets.md](./29-support-tickets.md) |
| 30 | Outbound HMAC Webhooks | Event subscriptions, HMAC-SHA256 `X-Webhook-Signature`, BullMQ retries & test pings | [30-outbound-webhooks.md](./30-outbound-webhooks.md) |
| 31 | Audit Logs | Non-blocking `res.on('finish')` capture, body secret redaction, MongoDB explorer | [31-audit-logs.md](./31-audit-logs.md) |
| 32 | Analytics, Funnel & Cohorts | Revenue aggregation, conversion funnel, retention cohorts, Redis dashboard pre-warming | [32-analytics-funnel-cohorts.md](./32-analytics-funnel-cohorts.md) |
