# 26. Feature Flags (`/feature-flags`)

## 1. Core Concept & Problem Solved

Deploying new code or disabling broken features shouldn't require code edits, server restarts, or redeployments:
- **Runtime Kill Switches & Gradual Rollouts**: Admins toggle flags via `PUT /api/v1/feature-flags/:key` with optional `rolloutPercentage` (`0–100`) and `allowedRoles` (`['admin', 'seller']`).
- **Deterministic User Bucketing**: Uses `SHA-256("${key}:${userId}") % 100` so a user at bucket `18` consistently gets the feature during a `25%` rollout without storing per-user flags.
- **60-Second Redis Cache + Write Invalidation**: Minimizes DB hits when `requireFeature('...')` guards hot API routes.

---

## 2. Flag Evaluation Pipeline

```mermaid
flowchart TD
  Req["Route with requireFeature('subscriptions')"] --> Cache["getFlagByKey() -> Redis ff:key (60s TTL)"]
  Cache --> Exists{"Flag record exists?"}
  Exists -->|No| Allow["Default: enabled = true"]
  Exists -->|Yes| On{"flag.enabled === true?"}
  On -->|No| Deny["503 Feature currently disabled"]
  On -->|Yes| Role{"allowedRoles empty or includes user.role?"}
  Role -->|No| Deny
  Role -->|Yes| Pct{"rolloutPercentage == 100?"}
  Pct -->|Yes| Allow
  Pct -->|No| Bucket["SHA-256(key:userId) mod 100 < rolloutPercentage?"]
  Bucket -->|Yes| Allow
  Bucket -->|No| Deny
```

---

## 3. Code Walkthrough

### Routes & Middleware ([src/routes/featureFlag.routes.js](../src/routes/featureFlag.routes.js), [src/middleware/featureFlag.middleware.js](../src/middleware/featureFlag.middleware.js))
- Public/Optional-Auth reads: `GET /api/v1/feature-flags` and `GET /api/v1/feature-flags/:key` evaluate flags specifically for the caller (`optionalAuth`).
- Admin writes: `PUT /:key` (`auditLog('FEATURE_FLAG_UPSERT')`) and `DELETE /:key` (`auditLog('FEATURE_FLAG_DELETE')`).
- **`requireFeature(flagKey)`** returns `503 Service Unavailable` whenever `isFeatureEnabled(flagKey, req.user)` returns `false`.

### Evaluation Engine ([src/services/featureFlag.service.js](../src/services/featureFlag.service.js))
- **`computeUserBucket(key, userId)`** ([lines 16-22](../src/services/featureFlag.service.js#L16-L22)): Reads `readUInt16BE(0) % 100` of the SHA-256 digest (`0..99`) for uniform, repeatable rollout cohorts.
- **`evaluateFlag(flag, user)`** ([lines 24-41](../src/services/featureFlag.service.js#L24-L41)): Defaults missing flags to `true` (opt-out model), checks `enabled`, `allowedRoles`, and `rolloutPercentage`.
- **`setFeatureFlag` & `deleteFlag`**: Upserts/removes in `FeatureFlag` and clears `ff:<key>` in Redis.

### Data Model
- **[src/models/FeatureFlag.js](../src/models/FeatureFlag.js)** indexes unique lowercase `key` and tracks `enabled`, `rolloutPercentage`, `allowedRoles`, and `updatedBy`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 25 - Bulk CSV/JSON Import & Export](./25-bulk-import-export.md) | [Next: 27 - Multi-Currency](./27-multi-currency.md)
