const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');
const logger = require('../../src/utils/logger');
const httpLogger = require('../../src/middleware/logger.middleware');
const { errorHandler } = require('../../src/middleware/error.middleware');
const AppError = require('../../src/utils/AppError');

describe('IST JSON Logger & Environment-Specific Log Files', () => {
  test('formats UTC dates accurately in IST (+05:30)', () => {
    const sampleUtc = new Date('2026-12-04T12:18:02.345Z');
    expect(logger.getISTTimestamp(sampleUtc)).toBe('2026-12-04T17:48:02.345+05:30');
  });

  test('resolves separate individual log files for development and production', () => {
    const devFiles = logger.getLogFiles('development');
    expect(devFiles.prefix).toBe('dev');
    expect(devFiles.access.endsWith(path.join('logs', 'dev-access.log'))).toBe(true);
    expect(devFiles.combined.endsWith(path.join('logs', 'dev-combined.log'))).toBe(true);
    expect(devFiles.error.endsWith(path.join('logs', 'dev-error.log'))).toBe(true);

    const prodFiles = logger.getLogFiles('production');
    expect(prodFiles.prefix).toBe('prod');
    expect(prodFiles.access.endsWith(path.join('logs', 'prod-access.log'))).toBe(true);
    expect(prodFiles.combined.endsWith(path.join('logs', 'prod-combined.log'))).toBe(true);
    expect(prodFiles.error.endsWith(path.join('logs', 'prod-error.log'))).toBe(true);
  });

  test('sanitiseData redacts sensitive fields and handles special objects safely', () => {
    const circular = { name: 'node' };
    circular.self = circular;

    const cleaned = logger.sanitiseData({
      email: 'user@example.com',
      password: 'secret-password',
      authorization: 'Bearer abc.def.ghi',
      buf: Buffer.from('hello'),
      circular,
    });

    expect(cleaned.email).toBe('user@example.com');
    expect(cleaned.password).toBe('[REDACTED]');
    expect(cleaned.authorization).toBe('[REDACTED]');
    expect(cleaned.buf).toEqual({ _type: 'Buffer', bytes: 5 });
    expect(cleaned.circular.self).toBe('[Circular]');
  });

  test('HTTP logger writes complete JSON details in IST for API hits and errors', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'log-test-'));
    const accessLogFile = path.join(tmpDir, 'test-access.log');

    const testApp = express();
    testApp.use(express.json());
    testApp.use((req, _res, next) => {
      req.id = 'req-test-123';
      next();
    });
    testApp.use(httpLogger.createHttpLogger({ filename: accessLogFile, consoleOutput: false }));

    testApp.post('/api/v1/orders/:id', (req, res) => {
      req.user = { _id: 'user-99', email: 'buyer@example.com', role: 'user' };
      res.status(200).json({
        success: true,
        orderId: req.params.id,
        accessToken: 'should-be-redacted',
      });
    });

    testApp.get('/api/v1/fail', (_req, _res, next) => {
      next(new AppError('Order not found', 404));
    });

    testApp.use(errorHandler);

    try {
      await request(testApp)
        .post('/api/v1/orders/ord-42?currency=INR')
        .set('Authorization', 'Bearer secret-jwt')
        .send({ amount: 1200, password: 'my-secret-password' })
        .expect(200);

      await request(testApp).get('/api/v1/fail').expect(404);

      // Wait briefly for Winston File transport stream flush
      await new Promise((r) => setTimeout(r, 150));

      const raw = fs.readFileSync(accessLogFile, 'utf8').trim();
      const lines = raw.split(/\r?\n/).map((line) => JSON.parse(line));
      expect(lines.length).toBe(2);

      const okLog = lines[0];
      expect(okLog.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+05:30$/);
      expect(okLog.timezone).toBe('IST (+05:30)');
      expect(okLog.requestId).toBe('req-test-123');
      expect(okLog.request.method).toBe('POST');
      expect(okLog.request.url).toBe('/api/v1/orders/ord-42?currency=INR');
      expect(okLog.request.route).toBe('/api/v1/orders/:id');
      expect(okLog.request.query).toEqual({ currency: 'INR' });
      expect(okLog.request.params).toEqual({ id: 'ord-42' });
      expect(okLog.request.body).toEqual({ amount: 1200, password: '[REDACTED]' });
      expect(okLog.request.headers.authorization).toBe('[REDACTED]');
      expect(okLog.user).toEqual({
        authenticated: true,
        id: 'user-99',
        email: 'buyer@example.com',
        role: 'user',
      });
      expect(okLog.response.statusCode).toBe(200);
      expect(typeof okLog.response.durationMs).toBe('number');
      expect(okLog.response.body).toEqual({
        success: true,
        orderId: 'ord-42',
        accessToken: '[REDACTED]',
      });

      const errLog = lines[1];
      expect(errLog.response.statusCode).toBe(404);
      expect(errLog.error).toBeDefined();
      expect(errLog.error.message).toBe('Order not found');
      expect(errLog.error.statusCode).toBe(404);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
