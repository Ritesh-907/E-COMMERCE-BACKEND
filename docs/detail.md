# BullMQ Architecture & Implementation Details

This document summarizes all BullMQ queues, workers, Bull Board UI integration, REST API endpoints, and Admin Dashboard wiring in this backend.

---

## 1. Queues & Workers

All BullMQ queues share the Redis connection parsed from `REDIS_URL` (default `redis://127.0.0.1:6379`) and use an isolated key prefix (`process.env.BULLMQ_PREFIX || "bullmq"`). Queues and workers are skipped when `NODE_ENV === "test"`.

### A. Email Queue (`email-queue`) — `src/jobs/email.job.js`
- **Queue Name**: `email-queue` (`emailQueue`)
- **Job Name**: `sendEmail`
- **Default Job Options**:
  - `attempts`: `3`
  - `backoff`: `{ type: "exponential", delay: 2000 }`
  - `removeOnComplete`: `{ count: 500 }`
  - `removeOnFail`: `{ count: 1000 }`
- **Supported Email Types** (`dispatchEmail(type, data)`):
  - `verification`
  - `passwordReset`
  - `orderReceived`
  - `orderConfirm`
  - `orderStatus`
  - `welcome`
  - `lowStock`
  - `securityAlert`
  - `accountDeactivated`
  - `backInStock`
  - `priceDrop`
  - `abandonedCart`
- **Helper (`addEmailJob(type, to, data, opts)`)**:
  - Enqueues the job into `emailQueue` when `emailQueue && isRedisReady()`.
  - Falls back to direct SMTP delivery via `dispatchEmail(type, data)` if Redis is unavailable so transactional emails are not dropped.
- **Callers**:
  - `src/controllers/auth.controller.js`: `dispatchVerificationEmail` (`verification`), `forgotPassword` (`passwordReset`), `verifyEmail` (`welcome`)
  - `src/events/user.events.js`: `verification`, `welcome`, `securityAlert`, `accountDeactivated`
  - `src/events/order.events.js`: `orderReceived`, `orderConfirm`, `orderStatus`

### B. Webhook Queue (`webhook-queue`) — `src/jobs/webhook.job.js`
- **Queue Name**: `webhook-queue` (`webhookQueue`)
- **Job Name**: `dispatchWebhook`
- **Concurrency**: `10`
- **Default Job Options**:
  - `attempts`: `5`
  - `backoff`: `{ type: "exponential", delay: 3000 }`
  - `removeOnComplete`: `{ count: 1000 }`
  - `removeOnFail`: `{ count: 2000 }`
- **Processor (`startWebhookWorker()`)**:
  - If `subscriptionId === "relayforge"`, dispatches via `publishToRelayForge(event, payload, "ecom:job:" + job.id)`.
  - Otherwise dispatches via `webhookService.deliverPayload({ subscriptionId, event, payload })`.
- **Helper (`addWebhookJob(subscriptionId, event, payload, opts)`)**:
  - Enqueues `"dispatchWebhook"` into `webhookQueue`, with direct delivery fallback on error or in `test` mode.

---

## 2. Worker Startup (`src/server.js`)

Inside `bootstrap()` (when `NODE_ENV !== "test"`):
- `initEmailJob()` starts the `email-queue` worker.
- `startWebhookWorker()` starts the `webhook-queue` worker.

---

## 3. Bull Board Visual Dashboard (`src/config/bullBoard.js`)

- **Mount Path**: `/admin/queues`
- **Registered Adapters**: `BullMQAdapter(emailQueue)` and `BullMQAdapter(webhookQueue)` via `@bull-board/express`.
- **Authentication & Security**:
  - Supports `?token=<JWT>` in the URL (stores an `httpOnly` `accessToken` cookie and sets `Authorization: Bearer <token>` for Bull Board SPA asset requests).
  - Protected by `protect`, `authorize("admin", "super-admin")`, and `requireMfa` when `NODE_ENV === "production"`.
  - Sets `X-Frame-Options: SAMEORIGIN` on `/admin/queues` so it can be embedded inside the Admin Dashboard `<iframe>` while keeping `X-Frame-Options: DENY` on all other routes.

---

## 4. Admin Queue REST API (`src/routes/queue.routes.js` & `src/controllers/queue.controller.js`)

Mounted at `/api/v1/queues` in `src/routes/index.js` and protected by `protect` + `authorize("admin", "super-admin")`:

| Method | Endpoint | Handler | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/queues` | `getQueues` | Returns availability, `isPaused`, and counts (`waiting`, `active`, `completed`, `failed`, `delayed`, `paused`) for `email-queue` and `webhook-queue`. |
| `GET` | `/api/v1/queues/:queueName/jobs` | `getQueueJobs` | Lists paginated jobs (`?status=all\|waiting\|active\|completed\|failed\|delayed&page=1&limit=20`) with `failedReason`, `stacktrace`, `data`, and BullMQ `getJobLogs(job.id)`. |
| `POST` | `/api/v1/queues/:queueName/jobs/:jobId/retry` | `retryQueueJob` | Re-queues a failed job via `job.retry()`. |
| `POST` | `/api/v1/queues/:queueName/clean` | `cleanQueueJobs` | Cleans `failed` or `completed` jobs via `queue.clean(0, 1000, status)`. |

---

## 5. Admin Dashboard Integration (`admin-dashboard/`)

- **Route**: `/queues` in `admin-dashboard/src/App.jsx`
- **Sidebar & Breadcrumb**:
  - **BullMQ logs** link under **System** in `admin-dashboard/src/layout/Sidebar.jsx`
  - Breadcrumb title `"BullMQ logs"` in `admin-dashboard/src/layout/Topbar.jsx`
- **Page (`admin-dashboard/src/pages/system/QueueLogsPage.jsx`)**:
  - Embeds `/admin/queues?token=<JWT>` in a full-height `<iframe>` inside a `Panel` (proxied to the backend in dev via `admin-dashboard/vite.config.js`), with **Reload board** and **Open in new tab** actions.
- **API Client (`admin-dashboard/src/api/system.js`)**:
  - Exposes `getQueues()`, `getQueueJobs(queueName, params)`, `retryQueueJob(queueName, jobId)`, and `cleanQueueJobs(queueName, status)`.
