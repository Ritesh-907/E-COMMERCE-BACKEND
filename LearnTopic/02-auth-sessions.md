# 02. Authentication & Sessions (`/auth`)

## 1. Core Concept & Problem Solved

Stateless JWTs alone cannot be revoked if a user logs out, gets a phone stolen, or changes their password. Conversely, hitting the database for session state on every single API request slows down the entire system.

This backend solves both using a **hybrid dual-token session architecture**:
- **Short-lived Access Token (JWT)** — sent in `Authorization: Bearer <token>` (or `accessToken` cookie), verified cryptographically with Redis-backed `User` hydration (`USER_CACHE_TTL = 300s`).
- **Long-lived Refresh Token (7 days)** — stored in an **`httpOnly`, `sameSite: strict` cookie**, rotated on every refresh, and persisted in MongoDB **only as a SHA-256 hash** alongside device metadata (`deviceId`, browser, OS, IP).

---

## 2. End-to-End Token & Rotation Flow

```mermaid
sequenceDiagram
  actor Client
  participant Auth as "auth.routes & auth.controller"
  participant AuthSvc as "auth.service"
  participant DB as "MongoDB (User & RefreshToken)"
  participant Email as "email.service / BullMQ"

  Client->>Auth: POST /api/v1/auth/register
  Auth->>DB: Check email & emailVerifyExpire
  Auth->>DB: Create User + hashed emailVerifyToken
  Auth->>Email: Queue verification email (non-blocking)
  Auth-->>Client: 201 Created

  Client->>Auth: POST /api/v1/auth/login
  Auth->>DB: Validate password + isVerified + isActive
  Auth->>AuthSvc: generateTokenPair(userId, UA, ip, deviceId)
  AuthSvc->>DB: Save SHA-256(refreshToken) + deviceInfo + 7d TTL
  Auth-->>Client: 200 OK (accessToken JSON + httpOnly refreshToken cookie)

  Client->>Auth: POST /api/v1/auth/refresh-token (with cookie)
  Auth->>AuthSvc: rotateRefreshToken(oldToken, ...)
  AuthSvc->>DB: Mark old hash isRevoked=true & insert new hash
  Auth-->>Client: Fresh accessToken + rotated cookie
```

---

## 3. Code Walkthrough

### Routes & Rate Limiting ([src/routes/auth.routes.js](../src/routes/auth.routes.js))
- **Brute-force protection**: `/register`, `/login`, `/forgot-password`, and `/resend-verification` are guarded by `authLimiter` (10 req / 15 min per IP), Joi schemas (`validate(...)`), and `auditLog(...)`.
- **Google OAuth 2.0**: `/auth/google` and `/auth/google/callback` use stateless Passport (`session: false`, `prompt: "select_account"`).

### Registration & Expired Re-Registration ([src/controllers/auth.controller.js](../src/controllers/auth.controller.js#L80-L131))
1. Checks if `email` already exists:
   - If `isVerified === true`, rejects (`Email is already registered.`).
   - If unverified and `emailVerifyExpire > Date.now()`, rejects and tells the user to verify or call `/auth/resend-verification`.
   - If unverified and the previous verification link **expired**, refreshes `name`, `password`, and generates a brand-new `emailVerifyToken` so abandoned signups don't permanently trap an email address.
2. Dispatches verification mail asynchronously via `dispatchVerificationEmail`, catching failures so HTTP registration does not crash if SMTP is slow.

### Token Rotation & Device Sessions ([src/services/auth.service.js](../src/services/auth.service.js))
- **`generateTokenPair`** ([lines 38-65](../src/services/auth.service.js#L38-L65)):
  - Signs JWT `accessToken` and `refreshToken`.
  - Hashes `refreshToken` with `hashToken()` (SHA-256) before saving to MongoDB — raw refresh tokens **never touch the database**.
  - Parses `user-agent` (`parseUserAgent`) and computes `deviceId` (`generateDeviceFingerprint(userAgent, ip, clientDeviceId)`).
- **`rotateRefreshToken`** ([lines 104-115](../src/services/auth.service.js#L104-L115)): Marks the old `RefreshToken` hash `isRevoked: true` and mints a fresh pair.
- **Session management endpoints**:
  - `GET /auth/sessions` lists active (`isRevoked: false`, `expiresAt > now`) devices.
  - `DELETE /auth/sessions/:sessionId` revokes one stolen/old device.
  - `DELETE /auth/sessions` revokes all devices (or keeps the current session when `?keepCurrent=true`).

### Middleware Verification ([src/middleware/auth.middleware.js](../src/middleware/auth.middleware.js))
- Checks `X-API-Key` first (machine auth), then `Authorization: Bearer ...` or `req.cookies.accessToken`.
- Checks Redis cache (`user:<id>`, TTL 300s) before querying MongoDB, verifying `isActive` and ensuring `passwordChangedAt <= token.iat` so password resets immediately invalidate older JWTs.

---

## 4. Database Design ([src/models/RefreshToken.js](../src/models/RefreshToken.js))

- **Unique token hash index**: `{ token: 1 }` for constant-time validation on refresh.
- **Compound session index**: `{ user: 1, isRevoked: 1, expiresAt: 1 }` for fast active-session listing and revocation.
- **TTL auto-cleanup**: `{ expiresAt: 1 }` with `{ expireAfterSeconds: 0 }` lets MongoDB automatically purge expired sessions.

---

## 5. Security & Edge Cases

- **Anti-enumeration**: `/auth/resend-verification` and `/auth/forgot-password` return generic responses so attackers cannot probe which emails exist.
- **MFA Handoff**: When a user has `mfaEnabled === true`, `/auth/login` issues a short-lived 5-minute `mfaToken` (`{ id, mfaPending: true }`) instead of full tokens; callers must complete Step 2 at `POST /api/v1/mfa/verify`.
- **Password change revocation**: Changing or resetting a password sets `passwordChangedAt`, rejecting any access tokens minted before the change.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 01 - Health & Metrics](./01-health-probes-metrics.md) | [Next: 03 - Multi-Factor Authentication](./03-mfa-totp.md)
