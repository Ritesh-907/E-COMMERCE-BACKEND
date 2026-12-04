'use strict';

const request      = require('supertest');
const app          = require('../../src/app');
const User         = require('../../src/models/User');
const emailService = require('../../src/services/email.service');

describe('Auth Integration Tests', () => {
  const testUser = {
    name:            'Alice Johnson',
    email:           'alice@example.com',
    password:        'SecurePassword123!',
    confirmPassword: 'SecurePassword123!',
  };

  describe('POST /api/v1/auth/register', () => {
    it('creates a new user and returns 201', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(testUser);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      const dbUser = await User.findOne({ email: testUser.email });
      expect(dbUser).toBeTruthy();
      expect(dbUser.name).toBe(testUser.name);
    });

    it('rejects duplicate email with 400 while verification token is active', async () => {
      // Register once
      await request(app).post('/api/v1/auth/register').send(testUser);

      // Attempt duplicate while unverified token is still active
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(testUser);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already registered/i);
    });

    it('allows re-registration and issues a new token when previous verification token expired', async () => {
      const spy = jest.spyOn(emailService, 'sendVerificationEmail').mockResolvedValue();

      const firstRes = await request(app).post('/api/v1/auth/register').send(testUser);
      expect(firstRes.status).toBe(201);
      const firstToken = spy.mock.calls[0][1];

      // Force previous token to expire
      await User.updateOne(
        { email: testUser.email },
        { $set: { emailVerifyExpire: new Date(Date.now() - 60_000) } }
      );

      // Old token should be rejected
      const expiredVerifyRes = await request(app).get(`/api/v1/auth/verify-email/${firstToken}`);
      expect(expiredVerifyRes.status).toBe(400);

      // Re-register with same email and new name/password
      const newPassword = 'UpdatedPassword123!';
      const secondRes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          name:            'Alice Updated',
          email:           testUser.email,
          password:        newPassword,
          confirmPassword: newPassword,
        });

      expect(secondRes.status).toBe(201);
      expect(secondRes.body.success).toBe(true);
      expect(spy).toHaveBeenCalledTimes(2);

      const secondToken = spy.mock.calls[1][1];
      expect(secondToken).toBeTruthy();
      expect(secondToken).not.toBe(firstToken);

      // Verify using the newly issued token
      const verifyRes = await request(app).get(`/api/v1/auth/verify-email/${secondToken}`);
      expect(verifyRes.status).toBe(200);

      // Now login works with the updated password
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: newPassword });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.accessToken).toBeDefined();

      // Re-registering after verified still returns 400
      const postVerifyReg = await request(app).post('/api/v1/auth/register').send(testUser);
      expect(postVerifyReg.status).toBe(400);

      spy.mockRestore();
    });

    it('validates password matching', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          ...testUser,
          confirmPassword: 'MismatchPassword123!',
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/resend-verification', () => {
    it('re-sends a fresh verification token for unverified accounts (even if expired)', async () => {
      const spy = jest.spyOn(emailService, 'sendVerificationEmail').mockResolvedValue();

      await request(app).post('/api/v1/auth/register').send(testUser);
      const originalToken = spy.mock.calls[0][1];

      await User.updateOne(
        { email: testUser.email },
        { $set: { emailVerifyExpire: new Date(Date.now() - 60_000) } }
      );

      const resendRes = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: testUser.email });

      expect(resendRes.status).toBe(200);
      expect(resendRes.body.success).toBe(true);
      expect(spy).toHaveBeenCalledTimes(2);

      const refreshedToken = spy.mock.calls[1][1];
      expect(refreshedToken).not.toBe(originalToken);

      const verifyRes = await request(app).get(`/api/v1/auth/verify-email/${refreshedToken}`);
      expect(verifyRes.status).toBe(200);

      spy.mockRestore();
    });

    it('returns generic 200 without sending email for unknown or already-verified users', async () => {
      const spy = jest.spyOn(emailService, 'sendVerificationEmail').mockResolvedValue();

      await User.create({
        name:       testUser.name,
        email:      testUser.email,
        password:   testUser.password,
        isVerified: true,
      });

      const verifiedRes = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: testUser.email });
      expect(verifiedRes.status).toBe(200);

      const unknownRes = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'nobody@example.com' });
      expect(unknownRes.status).toBe(200);

      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it('rejects invalid email with 422', async () => {
      const res = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'not-an-email' });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    beforeEach(async () => {
      // Create and verify user in database
      const user = await User.create({
        name:       testUser.name,
        email:      testUser.email,
        password:   testUser.password,
        isVerified: true,
      });
    });

    it('logs in verified user and returns accessToken + session cookie', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email:    testUser.email,
          password: testUser.password,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.accessToken).toBeDefined();
      expect(res.headers['set-cookie']).toBeDefined();
    });

    it('rejects incorrect password with 401', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email:    testUser.email,
          password: 'WrongPassword123!',
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });
});
