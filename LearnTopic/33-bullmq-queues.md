# 33. BullMQ Queues, Schedulers & Production Monitoring

## Overview
Background jobs, recurring schedulers, and webhook/bulk processing run on **BullMQ** backed by Redis (`BULLMQ_REDIS_URL` or `REDIS_URL`, `rediss://` TLS supported).

## Architecture
- **Central Registry (`src/jobs/registry.js`)**: Registers all 7 queues in one place:
  - `email-queue` (prioritized transactional/marketing emails, rate-limited, deduped)
  - `webhook-queue` (outbound webhooks + RelayForge, 4xx permanent failure detection)
  - `scheduler-queue` (8 recurring tasks via `upsertJobScheduler`, toggled by `USE_BULLMQ_SCHEDULERS`)
  - `stripe-webhook-queue` (idempotent `stripe-{event.id}` async Stripe event processing)
  - `bulk-queue` (async product import/export via `?async=true`)
  - `notification-queue` (chunked notification fan-out)
  - `dead-letter-queue` (stores exhausted/unrecoverable jobs for inspection & replay)
- **Redis Separation & Upstash Tuning (`src/config/bullmq.js`)**:
  - Uses no `ioredis` `keyPrefix` (uses BullMQ `prefix: bullmq`), `maxRetriesPerRequest: null`, and separate `BULLMQ_REDIS_URL`.
  - Recommended Upstash setting: `maxmemory-policy noeviction` on a dedicated Redis DB from the response cache (`ec:*`), so cache flushes never wipe queues.
  - Tuned worker options (`lockDuration: 60000`, `stalledInterval: 120000`, `drainDelay: 30`) reduce idle Upstash commands by ~70–85%.
- **Observability & Security**:
  - `QueueEvents` (`src/jobs/events.js`) pushes real-time events to Socket.IO room `admin:queues`.
  - Prometheus gauges in `/metrics` (`bullmq_queue_jobs`, `bullmq_queue_oldest_waiting_seconds`, `bullmq_queue_failed_jobs`, `bullmq_queue_workers_online`).
  - Admin REST API under `/api/v1/queues` redacts secrets in responses (`src/utils/redact.js`), enforces `super-admin` + `confirm: true` on destructive actions, and issues one-time 60s tickets (`POST /api/v1/queues/board-session`) for Bull Board (`/admin/queues`).
