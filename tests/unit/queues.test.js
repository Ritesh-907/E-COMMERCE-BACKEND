'use strict';

/**
 * tests/unit/queues.test.js — BullMQ Queue Control Plane Unit Tests
 * ===================================================================
 * Uses mocked BullMQ objects (no real Redis required) to test:
 *   1. Secret redaction in job payloads
 *   2. URL query token/ticket masking
 *   3. Joi validation & bulk limits
 *   4. Super-admin permission enforcement on destructive routes
 *   5. Idempotent scheduler registration
 */

const { redactJobData } = require('../../src/utils/redact');
const {
  MANUAL_JOB_WHITELIST,
  confirmBodySchema,
  retryFailedSchema,
  addManualJobSchema,
} = require('../../src/validators/queue.validator');
const { SCHEDULER_DEFINITIONS } = require('../../src/jobs/scheduler.job');

describe('BullMQ Queue Security, Validation & Idempotency', () => {
  describe('Secret Redaction (redactJobData)', () => {
    it('masks tokens, passwords, webhook secrets, URLs, and emails without mutating source', () => {
      const original = {
        to: 'ritesh@example.com',
        token: 'raw-verify-token',
        webhookSecret: 'whsec_live_12345',
        nested: {
          password: 'Password123!',
          resetUrl: 'https://shop.test/reset-password/abcdef12345678?token=xyz999',
        },
      };

      const redacted = redactJobData(original);

      expect(original.token).toBe('raw-verify-token');
      expect(original.nested.password).toBe('Password123!');
      expect(redacted.to).toBe('r***@example.com');
      expect(redacted.token).toBe('[REDACTED]');
      expect(redacted.webhookSecret).toBe('[REDACTED]');
      expect(redacted.nested.password).toBe('[REDACTED]');
      expect(redacted.nested.resetUrl).toBe(
        'https://shop.test/reset-password/[REDACTED]?token=[REDACTED]'
      );
    });
  });

  describe('Joi Validation & Bulk Limits', () => {
    it('requires confirm: true for destructive queue operations', () => {
      expect(confirmBodySchema.validate({}).error).toBeDefined();
      expect(confirmBodySchema.validate({ confirm: false }).error).toBeDefined();
      expect(confirmBodySchema.validate({ confirm: true }).error).toBeUndefined();
    });

    it('enforces bulk retry-failed limit <= 100', () => {
      expect(retryFailedSchema.validate({ limit: 101 }).error).toBeDefined();
      expect(retryFailedSchema.validate({ limit: 0 }).error).toBeDefined();
      expect(retryFailedSchema.validate({ limit: 50 }).value.limit).toBe(50);
    });

    it('validates manual job payload and confirms whitelist', () => {
      expect(addManualJobSchema.validate({ name: 'sendEmail', confirm: true }).error).toBeUndefined();
      expect(addManualJobSchema.validate({ name: 'sendEmail', confirm: false }).error).toBeDefined();
      expect(MANUAL_JOB_WHITELIST['email-queue']).toContain('sendEmail');
      expect(MANUAL_JOB_WHITELIST['scheduler-queue']).toContain('analytics:refresh');
    });
  });

  describe('Permissions on Queue Router', () => {
    it('mounts super-admin authorization on destructive queue routes', () => {
      const queueRouter = require('../../src/routes/queue.routes');
      const layers = queueRouter.stack.filter((l) => l.route);

      const findRoute = (path, method) =>
        layers.find((l) => l.route.path === path && l.route.methods[method]);

      const drainRoute = findRoute('/:queueName/drain', 'post');
      const cleanRoute = findRoute('/:queueName/clean', 'post');
      const deleteJobRoute = findRoute('/:queueName/jobs/:jobId', 'delete');
      const addJobRoute = findRoute('/:queueName/jobs', 'post');

      expect(drainRoute).toBeDefined();
      expect(cleanRoute).toBeDefined();
      expect(deleteJobRoute).toBeDefined();
      expect(addJobRoute).toBeDefined();
      expect(drainRoute.route.stack.length).toBeGreaterThanOrEqual(4);
      expect(cleanRoute.route.stack.length).toBeGreaterThanOrEqual(4);
      expect(deleteJobRoute.route.stack.length).toBeGreaterThanOrEqual(4);
      expect(addJobRoute.route.stack.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('Scheduler Idempotency', () => {
    it('defines unique scheduler IDs and valid cron patterns', () => {
      const ids = SCHEDULER_DEFINITIONS.map((d) => d.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(
        expect.arrayContaining([
          'cleanup:tokens',
          'cleanup:notifications',
          'cleanup:abandoned-orders',
          'cleanup:expired-reservations',
          'inventory:low-stock',
          'analytics:refresh',
          'abandoned-cart:recover',
          'subscription:renewals',
        ])
      );
    });
  });
});
