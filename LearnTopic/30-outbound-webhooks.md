# 30. Outbound Webhooks (`/webhooks`)

## 1. Core Concept & Problem Solved

External ERPs, warehouse systems, and custom storefronts need real-time push notifications when events occur (`order.created`, `order.paid`, etc.) without polling the API:
- **HMAC-SHA256 Payload Signing (`X-Webhook-Signature`)**: Every delivery is signed with the subscription's 64-char hex secret (`sha256=<digest>`) and verified using timing-safe comparison (`crypto.timingSafeEqual`).
- **Reliable BullMQ Retries (`5` attempts, exponential backoff)**: Transient receiver outages don't block HTTP requests—deliveries run asynchronously in `webhook-queue` (`concurrency: 10`).
- **Dead-Endpoint Circuit Breaker**: After `5` consecutive delivery failures (`failureCount >= 5`), the subscription automatically sets `isActive: false` so dead URLs stop consuming worker capacity.

---

## 2. Outbound Webhook Dispatch & Retry Architecture

```mermaid
flowchart TD
  Event["Domain Event: webhookService.trigger('order.paid', payload)"] --> Find["Find active WebhookSubscriptions matching event or '*'"]
  Find --> Enqueue["Queue in BullMQ webhook-queue (5 attempts, 3s exp backoff)"]
  Enqueue --> Worker["webhookWorker processes job -> deliverPayload()"]
  Worker --> Sign["Sign JSON body: HMAC-SHA256(secret) -> X-Webhook-Signature"]
  Sign --> Post["POST subscription.url (8s AbortController timeout)"]
  Post -->|2xx OK| Reset["failureCount = 0, save lastTriggeredAt & status"]
  Post -->|Error / Non-2xx| Inc["failureCount++ -> if >= 5: isActive = false + throw for BullMQ retry"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/webhook.routes.js](../src/routes/webhook.routes.js))
- Authenticated (`router.use(protect)`): `POST/GET /api/v1/webhooks`, `GET/PATCH/DELETE /:id`, and `POST /:id/test` (dispatches a test ping event).

### Signature & Delivery Engine ([src/services/webhook.service.js](../src/services/webhook.service.js))
- **`generateSecret()`** ([lines 20-22](../src/services/webhook.service.js#L20-L22)): Generates 32 random bytes (`64` hex chars).
- **`signPayload(secret, payload)`** ([lines 31-35](../src/services/webhook.service.js#L31-L35)): Computes `sha256=<hmac-hex>` over the exact serialized JSON string.
- **`verifySignature`** ([lines 45-56](../src/services/webhook.service.js#L45-L56)): Uses `crypto.timingSafeEqual` to prevent timing side-channel attacks.
- **`deliverPayload`** ([lines 68-147](../src/services/webhook.service.js#L68-L147)): Sends `X-Webhook-Signature`, `X-Webhook-Event`, `X-Webhook-ID` (`crypto.randomUUID()`), and `X-Webhook-Timestamp` with an `8000ms` abort timeout, tracking `failureCount` and auto-deactivating at `5`.
- **`trigger(event, payload)`** ([lines 157-180](../src/services/webhook.service.js#L157-L180)): Queries subscriptions matching `events: { $in: [event, '*'] }` and queues jobs in [webhook.job.js](../src/jobs/webhook.job.js) (which isolates BullMQ keys via `BULLMQ_PREFIX || 'bullmq'` and skips queue creation during `test`).

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 29 - Support Tickets](./29-support-tickets.md) | [Next: 31 - Audit Logs](./31-audit-logs.md)
