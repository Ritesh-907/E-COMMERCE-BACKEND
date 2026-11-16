'use strict';

const request = require('supertest');
const app     = require('../../src/app');
const User    = require('../../src/models/User');
const ApiKey  = require('../../src/models/ApiKey');

describe('API Key Integration Tests', () => {
  let userToken;
  let user;

  beforeEach(async () => {
    user = await User.create({
      name:       'Dev User',
      email:      'dev@example.com',
      password:   'Password123!',
      isVerified: true,
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'dev@example.com', password: 'Password123!' });

    userToken = loginRes.body.accessToken;
  });

  it('creates an API key and authenticates via x-api-key header', async () => {
    // 1. Create API key
    const createRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'Service Worker Key',
        permissions: ['read:products'],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.rawKey).toBeDefined();

    const rawKey = createRes.body.data.rawKey;

    // 2. Call protected user route using the raw API key instead of JWT!
    const testRes = await request(app)
      .get('/api/v1/users/me')
      .set('x-api-key', rawKey);

    expect(testRes.status).toBe(200);
    expect(testRes.body.data.user.email).toBe('dev@example.com');
  });

  it('rejects invalid API key', async () => {
    const testRes = await request(app)
      .get('/api/v1/users/me')
      .set('x-api-key', 'ak_live_invalidkey1234567890');

    expect(testRes.status).toBe(401);
  });
});
