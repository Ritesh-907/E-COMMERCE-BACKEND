const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const orderEmitter = require('../../src/events/order.events');
const productEmitter = require('../../src/events/product.events');
const eventBus = require('../../src/events/eventBus');
const {
  publishToRelayForge,
  verifyRelayForgeSignature,
} = require('../../src/services/relayforge.service');
const { registerRelayForgeListeners } = require('../../src/events/relayforge.listener');
const { _recentEventIds } = require('../../src/controllers/relayforgeWebhook.controller');

function signRelayForgeBody(rawBody, secret, ts) {
  const hex = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${rawBody}`, 'utf8')
    .digest('hex');
  return `v1=${hex}`;
}

describe('RelayForge Publisher, Listeners & Signed Receiver', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    _recentEventIds.clear();
  });

  test('publishToRelayForge returns null safely when unconfigured', async () => {
    delete process.env.RELAYFORGE_URL;
    delete process.env.RELAYFORGE_API_KEY;

    const result = await publishToRelayForge('order.created', { orderId: '123' }, 'key-1');
    expect(result).toBeNull();
  });

  test('publishToRelayForge posts JSON payload with Bearer token and Idempotency-Key', async () => {
    process.env.RELAYFORGE_URL = 'http://localhost:3000/';
    process.env.RELAYFORGE_API_KEY = 'rf_live_test_key';

    const calls = [];
    global.fetch = async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 201,
        json: async () => ({ data: { id: 'evt_01', eventType: 'order.paid' } }),
      };
    };

    const res = await publishToRelayForge(
      'order.paid',
      { orderId: 'ord-1', totalPrice: 49.99 },
      'ecom:order.paid:ord-1'
    );

    expect(res).toEqual({ id: 'evt_01', eventType: 'order.paid' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('http://localhost:3000/api/v1/events');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers.Authorization).toBe('Bearer rf_live_test_key');
    expect(calls[0].init.headers['Idempotency-Key']).toBe('ecom:order.paid:ord-1');
    expect(JSON.parse(calls[0].init.body)).toEqual({
      eventType: 'order.paid',
      payload: { orderId: 'ord-1', totalPrice: 49.99 },
    });
  });

  test('publishToRelayForge throws descriptive error on non-2xx responses', async () => {
    process.env.RELAYFORGE_URL = 'http://localhost:3000';
    process.env.RELAYFORGE_API_KEY = 'rf_live_bad_key';

    global.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Invalid tenant API key' } }),
    });

    await expect(publishToRelayForge('order.created', {})).rejects.toThrow(
      'RelayForge publish failed (order.created): Invalid tenant API key'
    );
  });

  test('verifyRelayForgeSignature verifies valid, dual-rotated, tampered, and stale timestamps', () => {
    const secret = 'whsec_test_secret_123';
    const rawBody = '{"eventType":"order.paid","data":{"id":"1"}}';
    const now = 1796400000;
    const validSig = signRelayForgeBody(rawBody, secret, now);

    expect(
      verifyRelayForgeSignature({
        rawBody,
        signatureHeader: validSig,
        timestampHeader: String(now),
        secret,
        nowSeconds: now + 30,
      }).valid
    ).toBe(true);

    // Dual signature support during secret rotation
    expect(
      verifyRelayForgeSignature({
        rawBody,
        signatureHeader: `v1=deadbeef, ${validSig}`,
        timestampHeader: String(now),
        secret,
        nowSeconds: now,
      }).valid
    ).toBe(true);

    // Tampered payload rejected
    expect(
      verifyRelayForgeSignature({
        rawBody: '{"eventType":"order.paid","data":{"id":"2"}}',
        signatureHeader: validSig,
        timestampHeader: String(now),
        secret,
        nowSeconds: now,
      }).valid
    ).toBe(false);

    // Timestamp outside +/- 300s replay window rejected
    expect(
      verifyRelayForgeSignature({
        rawBody,
        signatureHeader: validSig,
        timestampHeader: String(now - 301),
        secret,
        nowSeconds: now,
      }).valid
    ).toBe(false);
  });

  test('registerRelayForgeListeners bridges emitters cleanly to publishToRelayForge', async () => {
    process.env.RELAYFORGE_URL = 'http://localhost:3000';
    process.env.RELAYFORGE_API_KEY = 'rf_live_listener_key';

    const published = [];
    global.fetch = async (_url, init) => {
      published.push({
        headers: init.headers,
        body: JSON.parse(init.body),
      });
      return {
        ok: true,
        status: 201,
        json: async () => ({ data: { id: 'evt_mock' } }),
      };
    };

    registerRelayForgeListeners();

    orderEmitter.emit('order.cancelled', {
      order: { _id: 'ord-cancel-1', orderNumber: 'ORD-100', orderStatus: 'cancelled', totalPrice: 50 },
      user: { _id: 'u-1', name: 'Test Buyer', email: 'buyer@example.com' },
    });

    productEmitter.emit('product.priceDropped', {
      product: { _id: 'prod-1', name: 'Phone', slug: 'phone', price: 399, stock: 5 },
      oldPrice: 499,
    });

    eventBus.emit('suborder.delivered', {
      subOrderId: 'sub-1',
      parentOrderId: 'ord-1',
      sellerId: 'seller-1',
      sellerNetAmount: 90,
    });

    await new Promise((r) => setTimeout(r, 50));

    const eventTypes = published.map((p) => p.body.eventType);
    expect(eventTypes).toEqual(
      expect.arrayContaining(['order.cancelled', 'product.priceDropped', 'suborder.delivered'])
    );
  });

  test('POST /api/v1/webhooks/relayforge verifies raw HMAC signature and deduplicates eventId', async () => {
    const secret = 'whsec_endpoint_test_secret';
    process.env.RELAYFORGE_WEBHOOK_SECRET = secret;

    const payloadStr = JSON.stringify({ eventType: 'order.paid', orderId: 'ord-99' });
    const ts = Math.floor(Date.now() / 1000);
    const sig = signRelayForgeBody(payloadStr, secret, ts);

    const first = await request(app)
      .post('/api/v1/webhooks/relayforge')
      .set('Content-Type', 'application/json')
      .set('x-relayforge-signature', sig)
      .set('x-relayforge-timestamp', String(ts))
      .set('x-relayforge-event-id', 'evt_dedupe_1')
      .set('x-relayforge-delivery-id', 'dlv_1')
      .send(payloadStr);

    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      received: true,
      duplicate: false,
      eventId: 'evt_dedupe_1',
      deliveryId: 'dlv_1',
    });

    // Replay same eventId -> acknowledged as duplicate
    const second = await request(app)
      .post('/api/v1/webhooks/relayforge')
      .set('Content-Type', 'application/json')
      .set('x-relayforge-signature', sig)
      .set('x-relayforge-timestamp', String(ts))
      .set('x-relayforge-event-id', 'evt_dedupe_1')
      .set('x-relayforge-delivery-id', 'dlv_2')
      .send(payloadStr);

    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);

    // Invalid signature -> 401
    const badSig = await request(app)
      .post('/api/v1/webhooks/relayforge')
      .set('Content-Type', 'application/json')
      .set('x-relayforge-signature', 'v1=invalid')
      .set('x-relayforge-timestamp', String(ts))
      .send(payloadStr);

    expect(badSig.status).toBe(401);
  });
});
