'use strict';

/**
 * tests/integration/observability.test.js — Observability & Health Probes Tests
 * ==============================================================================
 */

const request = require('supertest');
const app = require('../../src/app');

describe('Phase 4: Observability, Metrics & Health Probes', () => {
  describe('Request ID & Correlation Middleware', () => {
    it('should generate an X-Request-ID header when not provided', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBeDefined();
      expect(res.headers['x-request-id'].length).toBeGreaterThan(10);
    });

    it('should propagate an existing incoming X-Request-ID header', async () => {
      const clientRequestId = 'custom-trace-uuid-12345';
      const res = await request(app)
        .get('/health')
        .set('X-Request-ID', clientRequestId);

      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBe(clientRequestId);
    });

    it('should include requestId in error responses', async () => {
      const customId = 'err-trace-test-999';
      const res = await request(app)
        .get('/api/v1/non-existent-endpoint-for-404')
        .set('X-Request-ID', customId);

      expect(res.status).toBe(404);
      expect(res.headers['x-request-id']).toBe(customId);
      expect(res.body.requestId).toBe(customId);
    });
  });

  describe('Health Probes', () => {
    it('GET /health (Liveness) returns 200 with memory and process stats', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.status).toBe('healthy');
      expect(res.body.uptime).toBeDefined();
      expect(res.body.memory).toBeDefined();
      expect(res.body.memory.heapUsedMb).toBeGreaterThanOrEqual(0);
    });

    it('GET /api/v1/health/live returns 200', async () => {
      const res = await request(app).get('/api/v1/health/live');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
    });

    it('GET /health/ready (Readiness) returns 200 with database check', async () => {
      const res = await request(app).get('/health/ready');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ready');
      expect(res.body.checks).toBeDefined();
      expect(res.body.checks.database.status).toBe('up');
      expect(res.body.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Prometheus Metrics', () => {
    it('GET /metrics returns prometheus text format metrics', async () => {
      // Trigger a request first so metrics are populated
      await request(app).get('/health');

      const res = await request(app).get('/metrics');

      expect(res.status).toBe(200);
      expect(res.text).toContain('node_');
      expect(res.text).toContain('http_requests_total');
      expect(res.text).toContain('http_request_duration_seconds');
      expect(res.text).toContain('http_active_requests');
    });

    it('GET /api/v1/health/metrics is accessible via API router', async () => {
      const res = await request(app).get('/api/v1/health/metrics');

      expect(res.status).toBe(200);
      expect(res.text).toContain('http_requests_total');
    });
  });
});
