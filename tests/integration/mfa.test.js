'use strict';

const request    = require('supertest');
const app        = require('../../src/app');
const User       = require('../../src/models/User');
const speakeasy  = require('speakeasy');

describe('MFA Integration Tests', () => {
  let userToken;
  let user;

  beforeEach(async () => {
    // Create verified user
    user = await User.create({
      name:       'Bob MFA',
      email:      'bob@example.com',
      password:   'Password123!',
      isVerified: true,
    });

    // Log in to get accessToken
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'bob@example.com', password: 'Password123!' });

    userToken = loginRes.body.accessToken;
  });

  it('GET /api/v1/mfa/status returns false initially', async () => {
    const res = await request(app)
      .get('/api/v1/mfa/status')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.mfaEnabled).toBe(false);
  });

  it('completes MFA setup, enables MFA, and logs in with TOTP code', async () => {
    // 1. Start setup
    const setupRes = await request(app)
      .post('/api/v1/mfa/setup')
      .set('Authorization', `Bearer ${userToken}`);

    expect(setupRes.status).toBe(201);
    expect(setupRes.body.data.secret).toBeDefined();
    expect(setupRes.body.data.qrDataUri).toBeDefined();

    const secret = setupRes.body.data.secret;

    // 2. Generate live TOTP code from secret
    const totpCode = speakeasy.totp({
      secret,
      encoding: 'base32',
    });

    // 3. Confirm first TOTP
    const verifySetupRes = await request(app)
      .post('/api/v1/mfa/verify-setup')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ totpCode });

    expect(verifySetupRes.status).toBe(200);
    expect(verifySetupRes.body.data.backupCodes).toHaveLength(10);

    // 3b. Verify GET /api/v1/mfa/status immediately reflects mfaEnabled = true
    const statusAfterRes = await request(app)
      .get('/api/v1/mfa/status')
      .set('Authorization', `Bearer ${userToken}`);

    expect(statusAfterRes.status).toBe(200);
    expect(statusAfterRes.body.data.mfaEnabled).toBe(true);

    // 4. Test login interception for MFA user
    const mfaLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'bob@example.com', password: 'Password123!' });

    expect(mfaLoginRes.status).toBe(200);
    const mfaData = mfaLoginRes.body.data || mfaLoginRes.body;
    expect(mfaData.mfaRequired).toBe(true);
    expect(mfaData.mfaToken).toBeDefined();

    // 5. Submit step 2 with TOTP code
    const step2Res = await request(app)
      .post('/api/v1/mfa/verify')
      .send({
        mfaToken: mfaData.mfaToken,
        totpCode,
      });

    expect(step2Res.status).toBe(200);
    const token = step2Res.body.data?.accessToken || step2Res.body.accessToken;
    expect(token).toBeDefined();
  });
});
