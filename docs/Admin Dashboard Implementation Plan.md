# Admin Dashboard: Implementation Plan

*For the Antigravity agent · Project: E-Commerce Backend (Node.js, Express, MongoDB) · Scope: admin panel, version 1*

## 1. Goal and ground rules

Build a web admin panel for the existing backend (REST API at `/api/v1`). It is used by users with the `admin` or `super-admin` role to run the store: orders, products, customers, sellers, promotions, support and system settings.

The look must be plain and formal, like a normal back-office tool (think accounting or inventory software). It must not look like a marketing site or a generated template. Section 5 is the design spec and is as important as the features.

Rules for the agent:

1. **Read before writing.** Before any UI code, read the backend: `README.md`, `src/routes/`, `src/controllers/`, `src/validators/` (Joi schemas give the exact request bodies), `src/utils/enums` and `constants`, and the admin OpenAPI file at `http://localhost:5000/api/v1/docs/admin.json` (dev only). The README does not list every query parameter or response shape. Never guess an endpoint, field name or enum value.
2. **Do not change the backend.** If something is missing, write it in `admin-dashboard/docs/BACKEND_GAPS.md` and tell the user. Do not patch it silently.
3. **Build only what this plan lists, in phase order.** After each phase, run the app against the real backend, then stop and summarise what works and what does not.
4. **Keep dependencies few.** Use only the libraries in section 2.
5. **Use real data.** No mock data, no lorem ipsum. Use the seeded backend.

## 2. Stack

| Area | Choice | Note |
| --- | --- | --- |
| Framework | React 18 + Vite, JavaScript (JSX) | Matches the backend language. TypeScript is fine if the user prefers it. |
| Routing | React Router |  |
| Server state | TanStack Query | Caching, loading and error states, refetch after mutations |
| HTTP | Axios | One shared client with auth interceptors |
| Forms | React Hook Form | Validation messages come from the backend where possible |
| Charts | Recharts | Used on the dashboard and reports only |
| Styling | Plain CSS with variables (`tokens.css`) | No UI kit, no Tailwind. This keeps the look controlled and plain. |

Alternative if the user wants speed over control: Ant Design with its default theme and no customisation. Do not mix it with custom CSS.

## 3. Project setup

Create a new folder `admin-dashboard/` at the repo root with its own `package.json`. The backend code stays unchanged.

```
admin-dashboard/
├── package.json
├── vite.config.js      (dev proxy: /api -> http://localhost:5000)
├── .env.example        VITE_API_BASE_URL=/api/v1  VITE_CURRENCY=USD
├── docs/BACKEND_GAPS.md
└── src/
    ├── api/            client.js + one file per domain (orders.js, products.js, ...)
    ├── auth/           AuthContext, ProtectedRoute, session restore
    ├── components/     shared UI (section 7)
    ├── layout/         Sidebar, Topbar, AppLayout
    ├── pages/          one folder per module
    ├── styles/         tokens.css, base.css, components.css
    └── utils/          format.js (money, dates), enums.js
```

Use the Vite dev proxy so the browser talks to the dashboard origin only. The refresh token is an httpOnly cookie, and a same-origin proxy avoids CORS and cookie problems. If the proxy is not used, the backend `CLIENT_URL` (default `http://localhost:3000`) must match the dashboard origin and CORS must allow credentials.

Run order: backend (`npm install`, `.env`, `npm run seed`, `npm run create-admin`, `npm run dev`), then `cd admin-dashboard && npm install && npm run dev`.

## 4. Backend facts that affect the frontend

- **Base URL:** `/api/v1`. Dev server runs on port 5000.
- **Success response:** `{ success, message, data }`.
- **List response:** `{ success, message, count, pagination: { total, page, limit, totalPages, hasNextPage, hasPrevPage }, data: [] }`.
- **Error response:** `{ success: false, message }`. Show `message` to the user as written.
- **Inconsistent shapes:** some data is nested under a key (`data.user`, `data.categories`, `data.wallet`), and login returns `accessToken` at the top level next to `data`. Handle this in the `api/` layer so pages never deal with it.
- **Auth:** access token (JWT, 15 minutes) goes in `Authorization: Bearer`. The refresh token is an httpOnly cookie used by `POST /auth/refresh-token`.
  - Keep the access token in memory only. Never use localStorage.
  - On app load, call refresh to restore the session.
  - On a 401, refresh once and retry the request. If that fails, go to login.
  - Send `withCredentials: true` on every request.
- **Login with MFA:** `POST /auth/login` returns either the tokens, or `mfaRequired: true` with an `mfaToken`. Then call `POST /mfa/verify` with the `mfaToken` and either `totpCode` or `backupCode`.
- **Roles:** after login check `user.role`. Only `admin` and `super-admin` may enter. Anyone else sees a plain “You do not have access to this application” message and is logged out. The backend still enforces roles. Check the code for any action that is `super-admin` only and hide or disable it for plain admins.
- **Rate limiting** is on (Redis). Debounce search inputs by 300 ms, set Query `staleTime` to 30 seconds, and do not fire large parallel batches.
- **Caching:** the dashboard analytics are cached for 5 minutes on the server, so figures can lag slightly. That is expected.
- **Money:** amounts are plain numbers in the base currency. Format with `Intl.NumberFormat` using `VITE_CURRENCY`.
- **Dates:** ISO strings. Show in the browser’s local time as `05 Dec 2026, 14:30`.

## 5. Visual design

### 5.1 Principle

Dense, neutral and predictable. Every screen is built from the same few parts: page header, filter row, table or form panel. Nothing is decorative.

### 5.2 Design tokens

Light theme (default):

| Token | Value |
| --- | --- |
| Page background | `#f5f6f8` |
| Panel background | `#ffffff` |
| Border | `#d9dde3`, 1px |
| Text primary / secondary | `#1f2933` / `#5f6b7a` |
| Sidebar background / text / active item | `#1d2733` / `#c9d1da` / `#2b3847` with white text |
| Primary action | `#1f5fbf` (hover `#194f9f`) |
| Danger | `#b42318` |
| Font | `-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif` |
| Sizes | body 14px, small 12px, section heading 16px/600, page title 20px/600, stat value 24px/600 |
| Spacing scale | 4, 8, 12, 16, 24 px |
| Radius | 4px everywhere (badges 2px) |
| Shadows | none (only a plain dark overlay behind dialogs) |
| Control height | 32px for buttons and inputs |

Dark theme (`[data-theme="dark"]`, persisted in `localStorage`):

| Token | Value |
| --- | --- |
| Page background | `#0f1419` |
| Panel background | `#161d26` |
| Table header / row hover | `#1c2530` / `#1f2936` |
| Border / subtle border | `#2b3544` / `#232d3b` |
| Text primary / secondary | `#e6edf3` / `#9aa5b1` |
| Sidebar background / text / active item | `#11171f` / `#c9d1da` / `#24303e` with white text |
| Primary action | `#3b82f6` (hover `#2563eb`) |
| Danger | `#dc352c` (hover `#b91c1c`) |

Status badges use a light tint with dark text in light mode (and muted dark tint with readable light text in dark mode), 12px, no icon and no dot:

| Meaning | Light bg / text | Dark bg / text |
| --- | --- | --- |
| Success (delivered, paid, approved, resolved) | `#e6f4ea` / `#1b7a43` | `#122d1f` / `#6ee7b7` |
| Warning (pending, in progress, waiting) | `#fdf2dc` / `#8a5300` | `#33250c` / `#fcd34d` |
| Danger (cancelled, rejected, failed, suspended) | `#fde8e6` / `#a12117` | `#371616` / `#fca5a5` |
| Info (processing, shipped, open) | `#e4edfa` / `#1a4c9a` | `#142642` / `#93c5fd` |
| Neutral (draft, closed, inactive) | `#eceff3` / `#3d4752` | `#242c37` / `#cbd5e1` |

Map each real enum value to one of these in `utils/enums.js`. Take the exact values from the backend code.

### 5.3 Layout

- **Sidebar:** fixed, 220px wide, dark. Text-only links under small uppercase group labels. No icons. The signed-in user’s name, “My account” and “Sign out” sit at the bottom.
- **Top bar:** 48px, panel surface, 1px bottom border. It shows a breadcrumb on the left and a plain text theme toggle button (“Dark mode” / “Light mode”) on the right.
- **Content:** 24px padding, full width of the remaining space.
- **Page header:** page title on the left and at most one primary button on the right.
- **Desktop first.** The minimum supported width is 1024px. Below 900px the sidebar collapses behind a plain “Menu” button. Wide tables scroll sideways inside their panel.

### 5.4 Components

- **Tables:** inside a white panel with a 1px border. Header row `#f3f4f6`, 12px semibold text. Rows are 40px high with 1px dividers and a very light hover (`#f9fafb`). Text is left aligned. Numbers and money are right aligned with tabular figures. Row actions are plain text links (“View”, “Edit”) in a right-aligned column, not icon buttons. Server-side pagination at the bottom: “Showing 1–20 of 142” on the left, Previous / Next and a page size select on the right.
- **Filters:** one row above the table with 32px controls. Selects and dates apply on change. Search applies after a 300 ms debounce. A “Clear filters” text link appears when any filter is set.
- **Forms:** labels above inputs (13px, weight 500), helper text 12px gray, error text 12px red directly under the field. Required fields are marked with `*`. Group fields in panels with a 16px heading. Save (primary) and Cancel (secondary) are right-aligned at the bottom of the form.
- **Stat boxes:** a panel with a 12px muted label and a 24px value. No icons, no trend arrows, no sparklines, no colour fills.
- **Charts:** one colour (the primary blue), subtle grid lines (`#e5e7eb` light / `#232d3b` dark), no gradient fill, no animation, 12px muted axis text, plain tooltip. At most one chart per page.
- **Dialogs:** a plain white panel on a 40% dark overlay. Confirmations for destructive actions state in one sentence what will happen. Buttons are Cancel and a red button named after the action (“Delete user”, “Refund order”), never “Yes” or “OK”.
- **States:** loading is the text “Loading…” inside the panel. Empty is one gray line such as “No orders match these filters.” Errors are a bordered box with the backend message and a Retry link. No skeleton shimmer, no illustrations.

### 5.5 Do not

- No gradients, glass or blur effects, glow, or large rounded corners.
- No emoji and no decorative icons. No coloured icon circles on stat boxes.
- No hero banners, “Welcome back” greetings, motivational text or animated counters.
- No purple or neon accents. Theme toggle uses a plain 32px text button (“Dark mode” / “Light mode”) without animations, icons, or glow effects.
- No toast that slides or bounces. Use a simple inline message at the top of the page for success and failure after an action.
- No placeholder text in place of labels.

### 5.6 Copy

Sentence case. Short plain nouns: “Orders”, “Revenue”, “Low stock products”. No exclamation marks. Show human identifiers (order number, SKU, email), not Mongo `_id` values.

## 6. Navigation and routes

| Group | Item | Route |
| --- | --- | --- |
| Overview | Dashboard | `/` |
| Sales | Orders | `/orders`, `/orders/:id` |
| Sales | Returns | `/returns`, `/returns/:id` |
| Sales | Support tickets | `/tickets`, `/tickets/:id` |
| Catalog | Products | `/products`, `/products/new`, `/products/:id` |
| Catalog | Categories | `/categories` |
| Catalog | Bundles | `/bundles` |
| Catalog | Reviews | `/reviews` |
| Catalog | Bulk import and export | `/bulk` |
| Customers | Users | `/users`, `/users/:id` |
| Marketplace | Sellers | `/sellers` |
| Marketplace | Seller payouts | `/payouts` |
| Promotions | Coupons | `/coupons` |
| Promotions | Flash sales | `/flash-sales` |
| Promotions | Gift cards | `/gift-cards` |
| Reports | Revenue, Products and categories, User growth, Funnel, Cohorts | `/reports/*` |
| System | Feature flags | `/settings/feature-flags` |
| System | Currencies | `/settings/currencies` |
| System | Tax rules | `/settings/tax-rules` |
| System | Webhooks | `/settings/webhooks` |
| System | Audit logs | `/audit-logs` |
| System | Operations | `/operations` |
| Account | My account | `/account` |

Wallet and loyalty are tabs on the user detail page, not separate menu items.

## 7. Shared components (build in phase 0)

`AppLayout`, `Sidebar`, `Topbar`, `PageHeader`, `Panel`, `DataTable` (server-side pagination, column config, empty and error states), `FilterBar`, `Pagination`, `StatusBadge`, `FormField`, `Select`, `DateRange`, `Modal`, `ConfirmDialog`, `DefinitionList` (label and value pairs for detail pages), `Tabs`, `InlineMessage`, `Money`, `DateTime`, `CopyOnce` (shows a secret one time with a copy button).

Every list page follows one pattern: PageHeader, FilterBar, DataTable. Every detail page follows one pattern: PageHeader with breadcrumb and status badge, then a main column of panels and a narrow right column for the summary and actions.

## 8. Phases

### Phase 0: Scaffold

Vite app, router, tokens and base CSS, layout shell, all shared components from section 7, the Axios client with the auth interceptors, and empty pages for every route.

**Done when:** the shell matches section 5, every sidebar link opens an empty page, and `npm run build` passes.

### Phase 1: Sign in and my account

- Login page: email, password, one button. Second step for MFA (6-digit code, with a “Use a backup code” link): `POST /auth/login`, `POST /mfa/verify`.
- Session restore on load (`POST /auth/refresh-token`), route guard, sign out (`POST /auth/logout`), no-access screen for non-admin roles.
- My account page with tabs:
  - Profile and password: `GET` and `PATCH /users/me`, `PATCH /users/me/password`.
  - Two-step verification: `GET /mfa/status`, `POST /mfa/setup` (show the QR code and manual key), `POST /mfa/verify-setup` (show the 10 backup codes once), `DELETE /mfa/disable`, `POST /mfa/backup-codes`.
  - Sessions: `GET /auth/sessions`, `DELETE /auth/sessions/:sessionId`, `DELETE /auth/sessions?keepCurrent=true`.
  - API keys: `GET` and `POST /api-keys`, `POST /api-keys/:id/rotate`, `DELETE /api-keys/:id`. The raw key is shown once.

**Done when:** an admin can sign in with and without MFA, a normal customer account is refused, a page refresh keeps the session, and an expired access token is renewed without the user noticing.

### Phase 2: Dashboard home

Layout from top to bottom:

1. Four stat boxes from `GET /analytics/dashboard` (revenue, orders, users, low-stock count).
2. A revenue chart from `GET /analytics/revenue` with a Daily / Weekly / Monthly select and a date range.
3. A “Needs attention” panel: counts that link to the matching filtered lists, such as pending orders, open tickets, pending return requests, pending seller applications and pending payouts. Read each count from the `pagination.total` of the list endpoint with `limit=1`.
4. Two tables side by side: Recent orders (`GET /orders/admin/all?limit=10`) and Top products (`GET /analytics/top-products?limit=5`).

**Done when:** all figures match what the endpoints return and every count links to a correctly filtered list.

### Phase 3: Orders and returns

- **Orders list** (`GET /orders/admin/all`): columns for order number, date, customer, items, total, payment status, order status. Filters only for params the backend supports (check the controller). Show the aggregated stats strip if the response includes it.
- **Order detail** (`GET /orders/:id`): items, shipping address, payment, price breakdown (items, shipping, tax, discount, total), vendor sub-orders, tracking timeline.
  - Update status: `PATCH /orders/admin/:id/status`. Offer only valid next states of the state machine (pending, processing, shipped, delivered).
  - Tracking number: `PATCH /orders/admin/:id/tracking`. Add a checkpoint: `POST /orders/admin/:id/tracking-events`.
  - Refund: `POST /payments/refund/:orderId` with full or partial amount and a confirm dialog.
  - Invoice download: `GET /orders/:id/invoice?format=pdf`.
- **Returns:** list `GET /returns` with a status filter, detail `GET /returns/:id`, status changes `PATCH /returns/:id/status` (approve, reject, items received), refund `POST /returns/:id/refund` with a choice of original payment or store credit.

**Done when:** an order can be moved from pending to delivered, a return can be approved and refunded, and invalid transitions are not offered.

### Phase 4: Catalog

- **Products:** list, create, edit, delete (`/products`). The product form has basic details, price and stock, category, brand, up to 5 images (multipart upload), a variants table (add and remove rows) and a bulk pricing tiers table. Translations are out of scope for version 1.
- **Categories:** tree list (`GET /categories?format=tree`), create and edit with an optional parent, delete.
- **Bundles:** list, create, edit, delete (`/bundles`), with product pickers and the computed savings shown read-only.
- **Reviews:** list (`GET /reviews`) with product and rating filters, and delete.
- **Bulk:** import from a CSV or JSON file (`POST /bulk/products/import`) with a results table listing each failed row and its error. Export buttons for products and orders (`GET /bulk/products/export`, `GET /bulk/orders/export`) as CSV or JSON.

**Done when:** a product with variants and images can be created, edited and deleted, and a bulk import with one bad row reports that row.

### Phase 5: Users and sellers

- **Users list** (`GET /users`) with search and role and active filters.
- **User detail** (`GET /users/:id`) with tabs:
  - Profile: edit `role` and `isActive` (`PATCH /users/:id`). Hard delete (`DELETE /users/:id`) requires typing the user’s email to confirm.
  - Wallet: `GET /wallet/admin/:userId` (balance and recent transactions), adjust credit or debit with a required reason (`POST /wallet/admin/:userId/adjust`), freeze or unfreeze (`PATCH /wallet/admin/:userId/freeze`).
  - Loyalty: award points (`POST /loyalty/admin/:userId/award`).
- **Sellers:** applications list with a status filter (`GET /sellers/admin/all`). Approve, reject or suspend with a commission rate input (`PATCH /sellers/admin/:id/verify`).
- **Seller payouts:** list (`GET /sellers/admin/payouts`) with approve and reject (`PATCH /sellers/admin/payouts/:payoutId`).

**Done when:** a pending seller can be approved and the user’s role changes accordingly, and a payout can be approved or rejected.

### Phase 6: Promotions

- **Coupons:** list with usage stats (`GET /coupons`, `GET /coupons/stats`), create, edit, delete. Fields cover type (percentage or fixed), value, limits and date range.
- **Flash sales:** list, create, edit, delete (`/flash-sales`). The form has a title, start and end time, and an items table (product, sale price, max per user, total quota).
- **Gift cards:** list, issue a promotional card, deactivate (`/gift-cards/admin`).

**Done when:** each can be created, edited and removed and the backend validation errors appear under the right fields.

### Phase 7: Support and audit

- **Tickets:** list with status, priority and category filters. Detail shows the message thread, a reply box (`POST /tickets/:id/messages`) and a side panel to change status, assign an agent and add a resolution note (`PATCH /tickets/:id/status`).
- **Audit logs:** list with filters for action, user, status code and date range (`GET /audit-logs`). Clicking a row opens the entry (`GET /audit-logs/:id`) with the request data in a plain `<pre>` block.

**Done when:** an admin can reply to and resolve a ticket, and audit entries can be filtered by date and action.

### Phase 8: Settings and operations

- **Feature flags:** list with raw rules (`GET /feature-flags?raw=true`), edit enabled, rollout percentage and allowed roles (`PUT /feature-flags/:key`), delete.
- **Currencies:** list, “Sync rates” button (`POST /currencies/admin/sync`), manual override (`PUT /currencies/admin/:code`).
- **Tax rules:** list, create, edit, delete (`/tax-rules`).
- **Webhooks:** list (`GET /webhooks?all=true`), create (signing secret shown once), edit events and active state, send test event, delete.
- **Operations:** live status from `GET /health/ready` (database and Redis, with latency), and plain links that open in a new tab to Bull Board (`/admin/queues`, which needs MFA) and `/metrics`.

**Done when:** a flag can be toggled and the change shows on the next load, and the operations page shows both services as up.

### Phase 9: Reports

Table-first pages with one chart at most each: revenue (period and range), top products and categories, user growth, funnel (`GET /analytics/funnel`, shown as a labelled list of figures), cohorts (`GET /analytics/cohorts`, shown as a table).

**Done when:** all report pages render real data and the date range filters work.

### Phase 10: Polish and handover

Consistent empty, loading and error states on every page, keyboard focus visible on all controls, page titles set per route, no console errors or warnings, a production build, and a short `admin-dashboard/README.md` with setup, env variables and a note on deployment (serve the dashboard and the API from the same domain, or configure CORS and cookie settings for the dashboard origin).

## 9. Things to verify in the backend (possible gaps)

Check each of these in the code before building the related page. If the backend cannot do it, record it in `BACKEND_GAPS.md` and build the closest thing that works.

1. **Unpublished products.** `GET /products` is a public listing and may return only published products. The admin product list needs drafts too.
2. **Order filters.** What query params `GET /orders/admin/all` accepts (status, payment status, date range, search, user) and what its stats object contains.
3. **Orders for one user.** Whether the user detail page can list that user’s orders.
4. **List response shapes** for users, sellers, payouts, returns and tickets, and which filters each supports.
5. **Super-admin only actions.** Which endpoints reject a plain `admin`.
6. **Refresh cookie settings.** The cookie path, `sameSite` and `secure` flags, and whether the dashboard origin works with them in production.
7. **Product Q&A moderation.** The backend has no admin list for questions, so it is out of scope for version 1.
8. **Exact enum values** for order, payment, return, ticket, seller and payout statuses, to map to badge colours.

## 10. Definition of done (every phase)

- It runs against the real backend with seeded data and an admin created by `npm run create-admin`.
- The happy path works and a backend error (400, 403, 404) shows its message in the UI.
- Loading, empty and error states exist.
- It matches section 5, with nothing on the “Do not” list.
- No console errors, and `npm run build` passes.
- The agent’s summary names what was built, what was skipped and any item added to `BACKEND_GAPS.md`.
