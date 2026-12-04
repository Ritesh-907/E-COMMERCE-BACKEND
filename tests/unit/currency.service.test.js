'use strict';

const request         = require('supertest');
const app             = require('../../src/app');
const User            = require('../../src/models/User');
const ExchangeRate    = require('../../src/models/ExchangeRate');
const currencyService = require('../../src/services/currency.service');
const cacheService    = require('../../src/services/cache.service');

describe('Currency Service — Free Live API Integration', () => {
  const originalFetch = global.fetch;
  const originalEnv   = process.env.NODE_ENV;

  afterEach(async () => {
    global.fetch = originalFetch;
    process.env.NODE_ENV = originalEnv;
    await currencyService.clearCurrencyCache();
  });

  it('fetches live rates from primary free API and falls back to Frankfurter if primary fails', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        result: 'success',
        time_last_update_utc: 'Thu, 03 Dec 2026 00:00:01 +0000',
        rates: { EUR: 0.91, INR: 84.2, SGD: 1.34 },
      }),
    });

    const primary = await currencyService.fetchLiveRatesFromFreeApi();
    expect(primary.provider).toBe('open.er-api.com');
    expect(primary.rates.INR).toBe(84.2);
    expect(primary.rates.SGD).toBe(1.34);

    // Simulate primary down -> fallback to Frankfurter
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          base: 'USD',
          date: '2026-12-03',
          rates: { EUR: 0.93, GBP: 0.78 },
        }),
      });

    const fallback = await currencyService.fetchLiveRatesFromFreeApi();
    expect(fallback.provider).toBe('api.frankfurter.app');
    expect(fallback.rates.EUR).toBe(0.93);
    expect(fallback.rates.USD).toBe(1);
  });

  it('syncs live rates via POST /api/v1/currencies/admin/sync while preserving manual overrides', async () => {
    await User.create({
      name:       'Currency Admin',
      email:      'curradmin@example.com',
      password:   'AdminPass123!',
      role:       'admin',
      isVerified: true,
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'curradmin@example.com', password: 'AdminPass123!' });
    const adminToken = loginRes.body.accessToken;

    // Pin EUR manually
    await request(app)
      .put('/api/v1/currencies/admin/EUR')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ rate: 0.88, name: 'Euro', symbol: '€' });

    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        result: 'success',
        time_last_update_utc: '2026-12-03T12:00:00Z',
        rates: { EUR: 0.95, INR: 85.0, SGD: 1.35 },
      }),
    });

    const syncRes = await request(app)
      .post('/api/v1/currencies/admin/sync')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ overwriteManual: false });

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.provider).toBe('open.er-api.com');
    expect(syncRes.body.data.skippedManual).toBe(1);

    const eurDoc = await ExchangeRate.findOne({ code: 'EUR' }).lean();
    const sgdDoc = await ExchangeRate.findOne({ code: 'SGD' }).lean();
    expect(eurDoc.rate).toBe(0.88);
    expect(eurDoc.source).toBe('manual');
    expect(sgdDoc.rate).toBe(1.35);
    expect(sgdDoc.source).toBe('api');

    // Convert USD -> SGD using newly synced live rate
    const convRes = await request(app).get('/api/v1/currencies/convert?amount=100&from=USD&to=SGD');
    expect(convRes.status).toBe(200);
    expect(convRes.body.data.conversion.convertedAmount).toBe(135);
  });

  it('auto-merges live API rates in non-test mode and falls back gracefully when offline', async () => {
    process.env.NODE_ENV = 'development';

    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        result: 'success',
        time_last_update_utc: '2026-12-03T12:00:00Z',
        rates: { EUR: 0.94, CHF: 0.87 },
      }),
    });

    const liveConv = await currencyService.convertAmount(100, 'USD', 'CHF');
    expect(liveConv.convertedAmount).toBe(87);
    expect(liveConv.source).toBe('api');

    // Clear cache and simulate offline -> falls back to DEFAULT_RATES
    await currencyService.clearCurrencyCache();
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));

    const offlineConv = await currencyService.convertAmount(100, 'USD', 'INR');
    expect(offlineConv.convertedAmount).toBe(8350);
    expect(offlineConv.source).toBe('default');
  });
});
