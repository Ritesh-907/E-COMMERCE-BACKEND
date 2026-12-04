# 32. Analytics, Funnel & Cohorts (`/analytics`)

## 1. Core Concept & Problem Solved

Running heavy multi-collection revenue, conversion funnel, and cohort retention aggregations on every admin page load would overload MongoDB. The analytics module solves this with **single-pass `$facet` pipelines + two-tier caching**:
- **Single Round-Trip KPI Aggregation**: Computes total revenue, today's revenue, monthly revenue, order status breakdown, total/today order counts, and top-selling product inside **one `$facet` query**.
- **Redis Pre-Warming + 5-Minute Controller TTL**: `analytics.job.js` pre-computes dashboard stats hourly in the background, and `analytics.controller.js` caches responses for 5 minutes via `cacheService.remember`.
- **Funnel & Cohort Intelligence**: Measures shopping cart conversion, AOV (Average Order Value), repeat-buyer rate, return rate, and monthly registration retention cohorts (`YYYY-MM`).

---

## 2. Analytics Caching & Aggregation Pipeline

```mermaid
flowchart TD
  Cron["Hourly analytics.job.js"] --> Prewarm["Pre-compute & warm Redis dashboard cache"]
  Admin["Admin GET /analytics/dashboard, /revenue, /funnel, /cohorts"] --> Auth["protect + authorize('admin') + adminLimiter"]
  Auth --> Cache{"Redis Cache Hit (5m TTL)?"}
  Cache -->|Hit| Fast["Return cached KPIs immediately"]
  Cache -->|Miss| Agg["analytics.service: MongoDB $facet / $lookup / $dateToString"]
  Agg --> Store["Store in Redis & return 200 OK"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/analytics.routes.js](../src/routes/analytics.routes.js))
- Locked down by `router.use(protect, authorize('admin'), adminLimiter)`.
- Endpoints:
  - `GET /dashboard` — overall revenue, order, user, low-stock, and top-product KPIs.
  - `GET /revenue?period=daily|weekly|monthly&from=...&to=...` — validated by `revenueQuerySchema` (`to` must be `>= from`).
  - `GET /top-products?limit=10`, `GET /top-categories`, `GET /user-growth`.
  - `GET /funnel` & `GET /cohorts`.

### Aggregation Engine ([src/services/analytics.service.js](../src/services/analytics.service.js))
- **`getDashboardStats()`** ([lines 61-146](../src/services/analytics.service.js#L61-L146)): Combines `Order.aggregate([$facet])`, `User.aggregate([$facet])`, and `Product.countDocuments` for low stock.
- **`getRevenueByPeriod(startDate, endDate, period)`** ([lines 158-180+](../src/services/analytics.service.js#L158-L180)): Groups paid orders using MongoDB `$dateToString` (`%Y-%m-%d`, `%Y-W%U`, or `%Y-%m`).
- **`getConversionFunnel()`** ([lines 307-368](../src/services/analytics.service.js#L307-L368)): Computes `averageOrderValue`, `paidConversionRate`, `deliveryCompletionRate`, `returnRate`, and `repeatBuyerRate` (users with `orderCount >= 2`).
- **`getCohortRetention()`** ([lines 375-422](../src/services/analytics.service.js#L375-L422)): Joins `User` with `orders` (`$lookup`), buckets users by signup month (`%Y-%m`), and calculates buyers, repeat buyers, total orders, and total paid spend across the latest 12 monthly cohorts.

### Background Job
- **[src/jobs/analytics.job.js](../src/jobs/analytics.job.js)** refreshes dashboard stats hourly in non-test environments.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 31 - Audit Logs](./31-audit-logs.md)
