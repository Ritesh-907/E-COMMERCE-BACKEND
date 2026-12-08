# RelayForge Integration Guide

This project integrates **RelayForge** for outbound event delivery and inbound webhook status callbacks.

---

## 1. Environment Variables (`.env`)

Make sure these variables are set in your `.env`:

```env
RELAYFORGE_URL=http://localhost:3000
RELAYFORGE_API_KEY=your_relayforge_api_key
RELAYFORGE_WEBHOOK_SECRET=your_relayforge_webhook_secret
```

- `RELAYFORGE_URL`: Base URL where your RelayForge server is running.
- `RELAYFORGE_API_KEY`: API key used when this backend sends requests/events to RelayForge.
- `RELAYFORGE_WEBHOOK_SECRET`: Secret used to verify inbound webhook signatures from RelayForge.

---

## 2. Inbound RelayForge Webhook Endpoint

RelayForge delivery callbacks are received at:

```text
POST /api/v1/webhooks/relayforge
```

- Configured in [src/routes/webhook.routes.js](src/routes/webhook.routes.js) and [src/app.js](src/app.js) (raw JSON body parsing is mounted before `express.json()` for signature verification).
- Handled by `handleRelayForgeWebhook` in [src/controllers/relayforgeWebhook.controller.js](src/controllers/relayforgeWebhook.controller.js).

---

## 3. Outbound Event Listeners

Domain events emitted on `eventBus` are forwarded to RelayForge via [src/events/relayforge.listener.js](src/events/relayforge.listener.js) (registered on server startup in [src/server.js](src/server.js)).

---

## 4. Using RelayForge in Admin Dashboard (`/settings/webhooks`)

1. Start your RelayForge service at `RELAYFORGE_URL` (e.g. `http://localhost:3000`).
2. Open **System → Webhooks** (`/settings/webhooks`) in the admin dashboard.
3. Click **New webhook**, enter your RelayForge HTTP ingest URL as **Endpoint URL**, set **Events** (e.g. `*`), and save.
4. Copy the generated **Webhook signing secret** if your endpoint verifies `X-Webhook-Signature`.
5. Click **Test** on the webhook row to dispatch a test payload.
