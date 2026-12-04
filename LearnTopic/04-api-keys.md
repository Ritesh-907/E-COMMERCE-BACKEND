# 04. Scoped Machine API Keys (`/api-keys`)

## 1. Core Concept & Problem Solved

Machine-to-machine scripts, CI/CD jobs, inventory sync connectors, and external services cannot easily perform interactive browser logins or cookie-based refresh token rotation. **Scoped API Keys** allow programmatic clients to authenticate via the `X-API-Key` header while enforcing:

- **One-time raw secret reveal**: Only a SHA-256 hash (`keyHash`) is stored in MongoDB.
- **Identifiable prefixes**: `ak_live_<first4>...<last4>` or `ak_test_...` lets admins identify keys in dashboards without exposing secrets.
- **Granular permissions, IP allowlists, expiry, and instant key rotation**.

---

## 2. Authentication & Lifecycle Flow

```mermaid
flowchart TD
  Req["Incoming API Request (X-API-Key Header)"] --> Protect["auth.middleware.protect()"]
  Protect --> Extract["extractApiKey(req)"]
  Extract -->|"Present"| Hash["ApiKey.hashKey(rawKey) -> SHA-256"]
  Hash --> Lookup["ApiKey.findOne({ keyHash, isActive: true })"]
  Lookup --> Valid{"Found & not expired?"}
  Valid -->|No| FallJWT{"Has Bearer JWT?"}
  Valid -->|Yes| LoadUser["Load User & attach req.user, req.apiKey"]
  LoadUser --> Touch["Async update lastUsedAt (non-blocking)"]
  Touch --> Next["Continue to Route Handler"]
```

---

## 3. Code Walkthrough

### Routes & Controller ([src/routes/apiKey.routes.js](../src/routes/apiKey.routes.js), [src/controllers/apiKey.controller.js](../src/controllers/apiKey.controller.js))
All `/api/v1/api-keys` endpoints require an authenticated user (`router.use(protect)`), with `auditLog(...)` attached to every mutation:
- **`GET /api/v1/api-keys`** (`getMyApiKeys`): Lists `name`, `keyPrefix`, `permissions`, `allowedIps`, `isActive`, `expiresAt`, and `lastUsedAt` sorted newest-first — **never** returns `keyHash`.
- **`POST /api/v1/api-keys`** (`createApiKey`): Calls `ApiKey.generateKey(env)` (`'live'` or `'test'`), calculates optional `expiresAt` from `expiresInDays`, defaults permissions to `['read:products', 'read:orders']`, persists the hash, and returns `rawKey` **once**.
- **`POST /api/v1/api-keys/:id/rotate`** (`rotateApiKey`): Detects `ak_test` vs `ak_live` from `keyPrefix`, generates a brand-new secret, overwrites `keyHash`/`keyPrefix`, resets `lastUsedAt`, and returns the new `rawKey` while immediately invalidating the old one.
- **`DELETE /api/v1/api-keys/:id`** (`revokeApiKey`): Deletes the key document scoped strictly to `{ _id: req.params.id, user: req.user._id }`.

### Auth Middleware Integration ([src/middleware/auth.middleware.js](../src/middleware/auth.middleware.js#L58-L77))
1. `protect` checks `extractApiKey(req)` before inspecting Bearer JWTs.
2. Computes SHA-256 via `ApiKey.hashKey(rawApiKey)` and queries `{ keyHash, isActive: true }`.
3. Rejects expired keys (`401`), loads the owning active `User`, fires a non-blocking `lastUsedAt` update, and sets `req.isApiKeyAuth = true` and `req.apiKey = keyDoc`.

---

## 4. Data Model ([src/models/ApiKey.js](../src/models/ApiKey.js))

- **Key format**: `` `ak_${env}_${crypto.randomBytes(24).toString('hex')}` `` (`48` hex chars of entropy + env tag).
- **`keyHash`**: `unique: true`, `select: false` (never exposed in default projections).
- **Indexes**:
  - `{ keyHash: 1 }` (`unique: true`) — fast lookup on incoming API requests.
  - `{ user: 1, isActive: 1 }` — user key management listing.
  - `{ expiresAt: 1 }` (`sparse: true`) — fast expiry queries.

---

## 5. Security & Edge Cases

- **Zero plaintext storage**: A database dump cannot impersonate machine clients because only SHA-256 digests are persisted.
- **User ownership isolation**: Users can only list, rotate, or revoke keys where `user === req.user._id`.
- **GDPR integration**: During account erasure (`privacy.service.js`), all API keys belonging to the erased user are deactivated (`isActive: false`).

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 03 - Multi-Factor Authentication](./03-mfa-totp.md) | [Next: 05 - Users & GDPR Privacy](./05-users-gdpr-privacy.md)
