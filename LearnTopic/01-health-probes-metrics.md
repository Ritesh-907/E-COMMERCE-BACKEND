# 01. Health, Probes & Metrics

## 1. Core Concept & Problem Solved

In production containers (Docker, Kubernetes, Render, ECS), orchestration platforms need automated answers to two very different questions—plus numeric telemetry for monitoring:

1. **Liveness ("Is the Node.js process alive?")** — Must return `200 OK` fast without hitting databases, so a temporary MongoDB hiccup does not cause Kubernetes to kill and restart the container unnecessarily.
2. **Readiness ("Can this instance serve live traffic?")** — Must actively ping MongoDB and Redis. If dependencies are unreachable, it returns `503 Service Unavailable` so load balancers temporarily stop routing traffic to this pod until dependencies recover.
3. **Prometheus Metrics ("How fast and healthy is traffic?")** — Exposes counters, histograms, and active connection gauges at `/metrics` for Grafana/Prometheus scraping.
4. **Queue Dashboard ("What are background workers doing?")** — Mounts Bull Board at `/admin/queues` for inspecting `email-queue` and `webhook-queue`.

---

## 2. End-to-End Flow

```mermaid
flowchart TD
  Probe["Orchestrator / Prometheus / Admin"]
  Probe -->|"GET /health or /health/live"| Live["getLiveness() - Process Uptime & RAM"]
  Probe -->|"GET /health/ready or /health/deep"| Ready["getReadiness() - Ping Dependencies"]
  Probe -->|"GET /metrics"| Metrics["getMetrics() - prom-client Registry"]
  Live -->|"Always 200 OK"| Resp200["JSON Status + Heap/RSS MB"]
  Ready --> MongoPing["mongoose.connection.db.admin().ping()"]
  Ready --> RedisPing["redisClient.ping() -> PONG"]
  MongoPing --> Decide{"DB up & (Dev or Redis up)?"}
  RedisPing --> Decide
  Decide -->|Yes| Ready200["200 OK (status: ready)"]
  Decide -->|No| Ready503["503 Service Unavailable"]
```

---

## 3. Code Walkthrough

### Route Mounts (Root & Versioned)
- **Root mounts** in [src/app.js](../src/app.js#L165-L170) expose `/metrics`, `/health`, `/health/live`, and `/health/ready` directly so Docker/Kubernetes probes work without `/api/v1` prefixes.
- **Versioned mounts** in [src/routes/health.routes.js](../src/routes/health.routes.js#L15-L27) mirror those under `/api/v1/health/*`, plus `/api/v1/health/deep` wrapped with `deprecate(...)` from [deprecation.middleware.js](../src/middleware/deprecation.middleware.js) to emit RFC 8594 `Deprecation` and `Sunset` headers pointing callers to `/api/v1/health/ready`.

### Controller Logic ([src/controllers/health.controller.js](../src/controllers/health.controller.js))
- **`getLiveness`** ([lines 21-38](../src/controllers/health.controller.js#L21-L38)): Reads `process.uptime()`, `process.pid`, and `process.memoryUsage()` (`rssMb`, `heapTotalMb`, `heapUsedMb`) and responds immediately with `200 OK`.
- **`getReadiness`** ([lines 44-109](../src/controllers/health.controller.js#L44-L109)):
  - Checks `mongoose.connection.readyState === 1` and executes `admin().ping()` while measuring latency in milliseconds.
  - Checks `redisClient.status === 'ready'` and runs `redisClient.ping()` (`PONG`).
  - **Environment-aware degradation**: In `development`, missing Redis marks Redis `disconnected` without failing the whole pod (`200 OK`), whereas in `production` (`NODE_ENV === 'production'`), Redis down flips `isReady = false` (`503`).
- **`getMetrics`** ([lines 114-123](../src/controllers/health.controller.js#L114-L123)): Sets `register.contentType` and outputs `await register.metrics()`.

### Request Telemetry ([src/middleware/metrics.middleware.js](../src/middleware/metrics.middleware.js))
Mounted early in [src/app.js](../src/app.js#L114), every incoming HTTP request:
1. Skips `/metrics` itself so scraping doesn't skew latency metrics.
2. Increments `httpActiveRequests` gauge on arrival and decrements on `res.on('finish')`.
3. Normalizes `route` using `req.baseUrl + req.route.path` instead of raw URLs (preventing metric cardinality explosion from dynamic `:id` params like `/products/123` vs `/products/456`).
4. Increments `httpRequestCounter` and records `durationSeconds` in `httpRequestDuration`.

---

## 4. Edge Cases & Design Decisions

- **JSON Access Logging**: Unlike older setups that dropped `/health` completely, [logger.middleware.js](../src/middleware/logger.middleware.js) records API hits (skipping only `/favicon.ico` and Swagger static assets) in IST JSON logs (`dev-access.log` / `prod-access.log`).
- **Bull Board Access**: `/admin/queues` is mounted in [src/app.js](../src/app.js#L201) via `setupBullBoard(app)` behind admin authentication.
- **Deprecated Route Signaling**: Keeping `/health/deep` alive with RFC 8594 headers prevents breaking older uptime monitors during migrations.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Next: 02 - Authentication & Sessions](./02-auth-sessions.md)
