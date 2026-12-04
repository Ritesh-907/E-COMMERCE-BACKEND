# 05. Users, Addresses & GDPR Privacy (`/users`)

## 1. Core Concept & Problem Solved

User management combines everyday e-commerce self-service (profile edits, Cloudinary/local avatar upload, multi-address shipping books, password updates, and notifications) with strict **GDPR compliance**:
- **Right to Data Portability (Article 20)** — `GET /api/v1/users/me/export-data` aggregates every collection tied to the user into one downloadable JSON bundle.
- **Right to Erasure (Article 17)** — `POST /api/v1/users/me/erase` anonymizes PII across user records and historical orders (preserving financial order totals for accounting integrity) while purging ephemeral collections and revoking every token and API key.

---

## 2. GDPR Erasure & User Route Flow

```mermaid
flowchart TD
  Req["POST /api/v1/users/me/erase"] --> Verify{"Password user or OAuth?"}
  Verify -->|Password| CheckPwd["comparePassword(currentPassword)"]
  Verify -->|OAuth| CheckConfirm["confirm === 'ERASE'"]
  CheckPwd --> Anon["Anonymize User doc: deleted_userId@anonymized.local"]
  CheckConfirm --> Anon
  Anon --> Revoke["Revoke RefreshTokens, deactivate ApiKeys, clear Redis cache"]
  Revoke --> Purge["Delete Cart, Wishlist, Notifications, Alerts, RecentlyViewed"]
  Purge --> Hist["Cancel Subscriptions & redact Order shippingAddress/email"]
```

---

## 3. Code Walkthrough

### Route Ordering & Guards ([src/routes/user.routes.js](../src/routes/user.routes.js))
- **Static `/me` routes MUST come before `/:id`**: Express evaluates routes top-to-bottom; declaring `/me`, `/me/password`, `/me/addresses`, `/me/export-data`, and `/me/erase` first ensures `/users/me` never hits `/:id` with `id = 'me'`.
- **Self-Service Endpoints**:
  - `GET / PATCH /api/v1/users/me` — profile retrieval and update with `uploadSingle('avatar')` and Joi `updateUserSchema`.
  - `PATCH /api/v1/users/me/password` — isolated endpoint requiring current password verification + `auditLog('PASSWORD_CHANGE')`.
  - `POST/PATCH/DELETE /api/v1/users/me/addresses` & `PATCH .../default` — manages embedded shipping addresses and toggles `isDefault`.
  - `GET /api/v1/users/me/notifications` & `PATCH /api/v1/users/me/notifications/read-all` — shortcut access to user notifications.
- **Admin Endpoints**: `GET /api/v1/users` and `GET/PATCH/DELETE /api/v1/users/:id` require `authorize('admin', 'super-admin')`.

### GDPR Service ([src/services/privacy.service.js](../src/services/privacy.service.js))
- **`exportUserData(userId)`** ([lines 40-95](../src/services/privacy.service.js#L40-L95)): Uses `Promise.all` with `.lean()` to pull sanitized profile details (explicitly excluding `password`, reset/verify tokens, and `mfaSecret`/`mfaBackupCodes`/`mfaTempSecret`), plus `Order`, `Return`, `Review`, `Wishlist`, `Wallet`, `WalletTransaction`, `LoyaltyAccount`, `LoyaltyTransaction`, `Subscription`, `Notification`, `ProductAlert`, and `SupportTicket` records.
- **`eraseUserAccount(userId, options)`** ([lines 102-185](../src/services/privacy.service.js#L102-L185)):
  1. Re-authenticates the user (`currentPassword` or `confirm === 'ERASE'` for passwordless OAuth users).
  2. Rewrites the user record to `name: 'Deleted User'`, `email: deleted_<id>@anonymized.local`, `isActive: false`, `isAnonymized: true`, `anonymizedAt: new Date()`, and `$unset`s `googleId` and MFA credentials.
  3. Revokes all refresh tokens, clears Redis `user:<id>`, deletes carts/wishlists/alerts/notifications/recently-viewed items, cancels active subscriptions, and redacts `shippingAddress.street` / `phone` / `paymentResult.email_address` on historical orders without breaking order totals.

---

## 4. Data Model Highlights ([src/models/User.js](../src/models/User.js))

- Sensitive fields (`password`, `mfaSecret`, `mfaTempSecret`, `mfaBackupCodes`, `emailVerifyToken`, `passwordResetToken`) are protected by `select: false`.
- `passwordChangedAt` automatically updates when `password` is modified so `protect` middleware invalidates pre-existing JWTs.
- `isAnonymized` prevents duplicate erasure attempts (`Account has already been erased.`).

---

## 5. Edge Cases & Security

- **Password vs OAuth Erasure**: Accounts created via Google OAuth have no password hash, so `eraseUserAccount` requires `{ confirm: "ERASE" }` instead of crashing on `comparePassword`.
- **Audit Trail**: Sensitive actions (`PASSWORD_CHANGE`, `ACCOUNT_DEACTIVATE`, `GDPR_DATA_EXPORT`, `GDPR_ACCOUNT_ERASE`, `ADMIN_UPDATE_USER`, `ADMIN_DELETE_USER`) record `AuditLog` entries.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 04 - API Keys](./04-api-keys.md) | [Next: 06 - Products & Discovery](./06-products-discovery.md)
