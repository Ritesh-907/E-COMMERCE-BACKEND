# Backend Operational Gaps & Recommendations

1. **Dedicated Upstash Queue Database (`BULLMQ_REDIS_URL`)**:
   - Currently `.env` falls back to `REDIS_URL` if `BULLMQ_REDIS_URL` is unset. For production, provision a separate Upstash Redis database with `maxmemory-policy noeviction` so cache eviction or `FLUSH` never affects BullMQ queues.
2. **Scheduler Rollback Toggle (`USE_BULLMQ_SCHEDULERS`)**:
   - BullMQ `upsertJobScheduler` is enabled by default (`USE_BULLMQ_SCHEDULERS=true`). Set `USE_BULLMQ_SCHEDULERS=false` to roll back immediately to `node-cron`.
3. **Admin Dashboard Real-time Transport**:
   - `admin-dashboard` uses a zero-dependency Engine.IO v4 WebSocket listener (`useQueueLiveUpdates.js`) with a 15s React Query polling fallback so no extra `socket.io-client` dependency is required.
