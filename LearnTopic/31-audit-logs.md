# 31. Audit Logs (`/audit-logs`)

## 1. Core Concept & Problem Solved

Security compliance and incident investigations require knowing **who** changed sensitive state (logins, MFA toggles, refunds, admin user edits, GDPR erasure, wallet freezes), **when** (in IST), **from what IP**, and **whether it succeeded**—without ever slowing down client responses or recording plaintext passwords/tokens:
- **Zero-Latency Post-Response Capture (`res.on('finish')`)**: Audit records are written after the HTTP response finishes sending, and DB errors are caught silently so audit failures never break user requests.
- **Automatic Secret Redaction**: `sanitiseBody()` strips sensitive fields (`password`, `token`, `refreshToken`, `accessToken`, `cardNumber`, `cvv`, `ssn`) into `'[REDACTED]'`.
- **Dual Persistence**: Logs simultaneously to Winston JSON files (`logs/dev-combined.log` / `logs/prod-combined.log` in IST) AND to MongoDB's `AuditLog` collection for structured admin querying.

---

## 2. Non-Blocking Audit Pipeline

```mermaid
flowchart TD
  Route["Protected Route with auditLog('PAYMENT_REFUND')"] --> Handler["Execute Controller & Send Response"]
  Handler --> Finish["res.on('finish') fires (Non-blocking)"]
  Finish --> Build["Build entry: actor, role, IP, UA, statusCode, IST timestamp, sanitised body/params"]
  Build --> Winston["logger.info('AUDIT', entry) -> JSON log file"]
  Build --> Mongo["AuditLog.create(...) -> MongoDB collection"]
  Mongo --> Query["Admin queries GET /api/v1/audit-logs & /:id"]
```

---

## 3. Code Walkthrough

### Audit Middleware ([src/middleware/audit.middleware.js](../src/middleware/audit.middleware.js))
- **`REDACTED_BODY_FIELDS`** ([lines 22-33](../src/middleware/audit.middleware.js#L22-L33)): Replaces sensitive request body keys with `'[REDACTED]'` before logging.
- **`auditLog(action)`** ([lines 58-113](../src/middleware/audit.middleware.js#L58-L113)):
  - Captures `action`, `userId`, `userRole`, `userEmail`, `ip`, `userAgent`, `method`, `path`, `statusCode`, `success` (`200–399`), `timestamp` (`logger.getISTTimestamp()`), `timezone: 'IST (+05:30)'`, `params`, and non-GET `body`.
  - Emits to Winston (`logger.info('AUDIT', entry)`) and persists asynchronously to `AuditLog.create(...)`.

### Admin Explorer Routes & Controller ([src/routes/auditLog.routes.js](../src/routes/auditLog.routes.js), [src/controllers/auditLog.controller.js](../src/controllers/auditLog.controller.js))
- Restricted strictly to `authorize('admin', 'super-admin')`.
- `GET /api/v1/audit-logs` supports paginated filtering by action, actor, resource, status, and date range; `GET /api/v1/audit-logs/:id` retrieves a single record.

### Data Model
- **[src/models/AuditLog.js](../src/models/AuditLog.js)** indexes `action`, `actor`, `createdAt`, and `resource` for fast timeline investigations.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 30 - Outbound Webhooks](./30-outbound-webhooks.md) | [Next: 32 - Analytics, Funnel & Cohorts](./32-analytics-funnel-cohorts.md)
