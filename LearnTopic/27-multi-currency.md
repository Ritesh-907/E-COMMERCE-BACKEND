# 27. Multi-Currency (`/currencies`)

## 1. Core Concept & Problem Solved

International shoppers want prices displayed in their local currency (`INR`, `EUR`, `GBP`, `JPY`, etc.) without relying on paid third-party FX APIs or single points of failure:
- **3-Layer Rate Resolution**:
  1. **Offline `DEFAULT_RATES`** (`USD`, `EUR`, `GBP`, `INR`, `CAD`, `AUD`, `JPY`) guarantee conversion never fails even with zero network.
  2. **Free Live No-Key FX APIs** — fetches `160+` live currencies from `open.er-api.com/v6/latest/USD` (primary) with automatic fallback to ECB rates at `api.frankfurter.app`, cached in Redis + in-memory cache (`LIVE_RATES_TTL_SECONDS = 3600`).
  3. **Admin Manual DB Overrides (`ExchangeRate`)** — always win over API rates when an admin pins a custom rate via `PUT /currencies/admin/:code`.
- **Zero-Decimal Currency Formatting**: Automatically rounds `JPY`, `KRW`, `VND` to 0 decimals instead of cents.

---

## 2. Layered Rate Resolution & Live Sync

```mermaid
flowchart TD
  Req["GET /currencies or /currencies/convert"] --> Mem{"In-memory / Redis cache valid?"}
  Mem -->|Miss| API1["Primary Free API: open.er-api.com (4s timeout)"]
  API1 -->|Fail| API2["Fallback Free API: api.frankfurter.app"]
  API1 -->|OK| Merge["Merge Layers: DEFAULT_RATES < Live API < Admin DB Overrides"]
  API2 --> Merge
  Mem -->|Hit| Merge
  Merge --> Convert["convertAmount(amount, from, to) via USD pivot"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/currency.routes.js](../src/routes/currency.routes.js))
- Public: `GET /api/v1/currencies` and `GET /api/v1/currencies/convert?amount=100&from=USD&to=INR`.
- Admin (`authorize('admin', 'super-admin')`):
  - `POST /api/v1/currencies/admin/sync` — forces a live refresh from the free APIs, clears caches, and persists synced rates into MongoDB `ExchangeRate`.
  - `PUT /api/v1/currencies/admin/:code` — creates or pins a manual override rate (`source: 'manual'`).

### Service ([src/services/currency.service.js](../src/services/currency.service.js))
- **`fetchLiveRatesFromFreeApi()`** ([lines 100-136](../src/services/currency.service.js#L100-L136)): Uses native `fetch` with `AbortController` (`LIVE_API_TIMEOUT_MS = 4000ms`) so slow external providers never block requests.
- **`getCachedLiveRates()`** ([lines 150-172](../src/services/currency.service.js#L150-L172)): Skipped during `NODE_ENV === 'test'` (offline determinism) unless explicitly synced; stores both in Redis (`cacheService.remember`) and in-process `memoryLiveCache`.
- **`listCurrencies()`** ([lines 174-220+](../src/services/currency.service.js#L174-L220)): Layers defaults -> live API -> MongoDB `ExchangeRate` (keeping manual admin overrides highest priority, while preferring fresher live API rates over older DB `'api'` snapshots).
- **`localizeDocument()`**: Also translates localized `translations` subfields (`?lang=...` / `Accept-Language`) for products and categories.

### Data Model & Middleware
- **[src/models/ExchangeRate.js](../src/models/ExchangeRate.js)** stores `code`, `name`, `symbol`, `rate`, `source` (`manual` | `api`), `provider`, `lastSyncedAt`, and `isActive`.
- **[src/middleware/locale.middleware.js](../src/middleware/locale.middleware.js)** attaches requested currency (`?currency=...` / `X-Currency`) & language preferences onto `req`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 26 - Feature Flags](./26-feature-flags.md) | [Next: 28 - Regional Tax Rules](./28-regional-tax-rules.md)
