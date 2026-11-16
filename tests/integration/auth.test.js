'use strict';

const request = require('supertest');
const app     = require('../../src/app');
const User    = require('../../src/models/User');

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

    it('rejects duplicate email with 400', async () => {
      // Register once
      await request(app).post('/api/v1/auth/register').send(testUser);

      // Attempt duplicate
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(testUser);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already registered/i);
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
