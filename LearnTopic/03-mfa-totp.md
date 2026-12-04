# 03. Multi-Factor Authentication (`/mfa`)

## 1. Core Concept & Why TOTP Works Offline

When you scan the QR code in Google Authenticator, **your phone never contacts this server again** to generate codes. Even in Airplane Mode with zero internet, the authenticator app produces the exact same 6-digit code as the backend because both sides run the same **RFC 6238 (TOTP)** algorithm on two shared inputs:

1. **Shared Secret Key (`secret`)** — generated once (`20` random bytes encoded in Base32) and embedded in the QR code.
2. **Current UTC Time in 30-second buckets** — read independently from your phone's clock and the server's clock.

---

## 2. End-to-End Architecture & Offline Sync

```mermaid
flowchart LR
  QR["QR Code (otpauth URI + BASE32 secret)"] --> Phone["Authenticator App (Secret + Phone UTC Clock)"]
  DB["MongoDB User.mfaSecret (select: false)"] --> Server["Backend Verify (Secret + Server UTC Clock)"]
  Phone -->|"HMAC-SHA1(Secret, floor(UTC/30))"| Code1["6-digit TOTP"]
  Server -->|"Check window [-1, 0, +1]"| Match{"Code Valid?"}
  Code1 --> Match
```

```mermaid
sequenceDiagram
  actor User
  participant App as "Authenticator App (Offline)"
  participant API as "MFA API (/api/v1/mfa)"
  participant DB as "MongoDB (User)"

  Note over User,DB: Setup Phase (Requires Bearer JWT)
  User->>API: POST /mfa/setup
  API->>DB: Save mfaTempSecret (mfaEnabled remains false)
  API-->>User: qrDataUri + otpauthUrl + base32 secret
  User->>App: Scan QR code (stores secret locally)
  User->>API: POST /mfa/verify-setup { totpCode }
  API->>API: speakeasy.totp.verify(mfaTempSecret, window: 1)
  API->>DB: Promote mfaSecret, enable mfaEnabled=true, save hashed backupCodes
  API-->>User: Return 10 raw backup codes (shown once)

  Note over User,DB: Login Phase (2-Step Auth)
  User->>API: POST /auth/login (email + password)
  API-->>User: 5-min mfaToken (mfaPending: true)
  User->>API: POST /mfa/verify { mfaToken, totpCode or backupCode }
  API-->>User: Full accessToken + refreshToken cookie
```

---

## 3. TOTP Mathematics (RFC 6238)

Every 30 seconds, both Google Authenticator and `speakeasy.totp.verify()` execute these 4 steps:

1. **Time Counter $T$**:
   $$T = \left\lfloor \frac{\text{Unix Timestamp (UTC seconds)}}{30} \right\rfloor$$
   Because UTC Unix time does not depend on display timezone, a user in IST (`+05:30`) and a server in UTC compute the exact same $T$.
2. **HMAC-SHA1 Digest**: Decode the Base32 secret to 20 bytes $K$, pack $T$ as an 8-byte big-endian integer, and compute $\text{HMAC} = \text{HMAC-SHA1}(K, T)$.
3. **Dynamic Truncation**: Read the bottom 4 bits of byte 19 (`offset = HMAC[19] & 0x0f`), extract 4 bytes from `HMAC[offset..offset+3]`, and mask with `0x7fffffff` to get a 31-bit integer `binCode`.
4. **6-Digit Modulo**:
   $$\text{TOTP} = \text{binCode} \bmod 10^6$$
   Zero-padded to 6 digits.

### Clock Drift Tolerance (`window: 1`)
In [mfa.service.js](../src/services/mfa.service.js#L86-L122), both `verifyAndEnableMfa` and `verifyTotpCode` pass `window: 1`, which checks three 30-second counters (`[T - 1, T, T + 1]`). This absorbs +/-30s of clock skew or timer boundary flips. Offline codes only break if the device clock drifts by more than ~60 seconds from true UTC.

---

## 4. Code Walkthrough

### Setup & Verification ([src/services/mfa.service.js](../src/services/mfa.service.js))
- **`generateSetupSecret`** ([lines 52-74](../src/services/mfa.service.js#L52-L74)): Calls `speakeasy.generateSecret({ length: 20, name, issuer })`, stores the temporary secret in `user.mfaTempSecret`, and builds a PNG data URI via `QRCode.toDataURL(otpauthUrl)`. Storing in `mfaTempSecret` ensures an incomplete setup never locks the user out.
- **`verifyAndEnableMfa`** ([lines 81-107](../src/services/mfa.service.js#L81-L107)): Validates the user's first 6-digit code against `mfaTempSecret`, promotes it to `mfaSecret`, clears `mfaTempSecret`, flips `mfaEnabled = true`, and generates **10 one-time backup codes** (`BACKUP_CODE_COUNT = 10`, `BACKUP_CODE_BYTES = 8` -> 16 uppercase hex chars each), storing only their **SHA-256 hashes** (`{ codeHash, used: false }`).
- **`verifyBackupCode`** ([lines 127-142](../src/services/mfa.service.js#L127-L142)): Normalizes case/whitespace, hashes with SHA-256, matches an unused entry, and marks `entry.used = true`.
- **`disableMfa` & `regenerateBackupCodes`** ([lines 146-166](../src/services/mfa.service.js#L146-L166)): Wipes MFA secrets/codes or rotates backup codes.

### Controller & Routes ([src/controllers/mfa.controller.js](../src/controllers/mfa.controller.js), [src/routes/mfa.routes.js](../src/routes/mfa.routes.js))
- `POST /api/v1/mfa/verify` is public (uses `mfaToken`, protected by `mfaLimiter`) and verifies `decoded.mfaPending === true` before accepting `totpCode` or `backupCode` and issuing a full session.
- `DELETE /api/v1/mfa/disable` requires **both** the user's current password and a live TOTP/backup code, then calls `authService.revokeAllUserTokens(user._id)` to invalidate every existing session.

---

## 5. Data Security ([src/models/User.js](../src/models/User.js#L97-L125))

- `mfaSecret`, `mfaTempSecret`, and `mfaBackupCodes` all use `select: false` so standard `User.find*` responses never leak MFA secrets.
- Every MFA mutation (`MFA_SETUP_STARTED`, `MFA_ENABLED`, `MFA_LOGIN_VERIFY`, `MFA_DISABLED`, `MFA_BACKUP_CODES_REGENERATED`) writes a structured entry to `AuditLog`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 02 - Auth & Sessions](./02-auth-sessions.md) | [Next: 04 - API Keys](./04-api-keys.md)
