const request = require('supertest');
const app = require('../../src/app');
const { buildRoleSpec, swaggerSpec } = require('../../src/docs/swagger');

describe('Role-specific Swagger specs and UI routes', () => {
  test('base OpenAPI YAML parses cleanly and includes newly added endpoints', () => {
    expect(swaggerSpec).toBeDefined();
    expect(swaggerSpec.openapi).toMatch(/^3\./);
    expect(swaggerSpec.paths['/auth/resend-verification']).toBeDefined();
    expect(swaggerSpec.paths['/currencies/admin/sync']).toBeDefined();
    expect(swaggerSpec.paths['/currencies/admin/{code}']).toBeDefined();
  });

  test('buildRoleSpec filters endpoints properly by role', () => {
    const userSpec = buildRoleSpec(swaggerSpec, 'user');
    const sellerSpec = buildRoleSpec(swaggerSpec, 'seller');
    const adminSpec = buildRoleSpec(swaggerSpec, 'admin');

    // User spec includes customer & public routes, excludes admin & seller-only routes
    expect(userSpec.paths['/cart/items']).toBeDefined();
    expect(userSpec.paths['/orders']).toBeDefined();
    expect(userSpec.paths['/auth/resend-verification']).toBeDefined();
    expect(userSpec.paths['/users/{id}']).toBeUndefined();
    expect(userSpec.paths['/analytics/dashboard']).toBeUndefined();
    expect(userSpec.paths['/sellers/admin/{id}/verify']).toBeUndefined();

    // Seller spec includes seller & catalog write routes, excludes admin-only & cart routes
    expect(sellerSpec.paths['/sellers/me/orders']).toBeDefined();
    expect(sellerSpec.paths['/products']?.post).toBeDefined();
    expect(sellerSpec.paths['/bulk/products/import']).toBeDefined();
    expect(sellerSpec.paths['/users/{id}']).toBeUndefined();
    expect(sellerSpec.paths['/analytics/dashboard']).toBeUndefined();
    expect(sellerSpec.paths['/cart/items']).toBeUndefined();

    // Admin spec includes admin operations, excludes customer cart & seller portal
    expect(adminSpec.paths['/users']).toBeDefined();
    expect(adminSpec.paths['/analytics/dashboard']).toBeDefined();
    expect(adminSpec.paths['/orders/admin/all']).toBeDefined();
    expect(adminSpec.paths['/sellers/admin/{id}/verify']).toBeDefined();
    expect(adminSpec.paths['/currencies/admin/sync']).toBeDefined();
    expect(adminSpec.paths['/cart/items']).toBeUndefined();
    expect(adminSpec.paths['/sellers/me/orders']).toBeUndefined();
  });

  test('GET /api/v1/docs.json serves full spec', async () => {
    const res = await request(app).get('/api/v1/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.paths['/auth/resend-verification']).toBeDefined();
    expect(res.body.paths['/cart/items']).toBeDefined();
    expect(res.body.paths['/sellers/me/orders']).toBeDefined();
    expect(res.body.paths['/analytics/dashboard']).toBeDefined();
  });

  test.each([
    ['user', '/cart/items', '/analytics/dashboard'],
    ['seller', '/sellers/me/orders', '/cart/items'],
    ['admin', '/analytics/dashboard', '/cart/items'],
  ])('GET /api/v1/docs/%s.json serves role-filtered spec', async (role, expectedPath, excludedPath) => {
    const res = await request(app).get(`/api/v1/docs/${role}.json`);
    expect(res.status).toBe(200);
    expect(res.body.paths[expectedPath]).toBeDefined();
    expect(res.body.paths[excludedPath]).toBeUndefined();
    expect(res.body.info.description).toContain(`/api/v1/docs/${role}/`);
  });

  test.each(['user', 'seller', 'admin'])(
    'GET /api/v1/docs/%s redirects to trailing slash and serves isolated swagger-ui-init.js',
    async (role) => {
      const redirectRes = await request(app).get(`/api/v1/docs/${role}`);
      expect(redirectRes.status).toBe(301);
      expect(redirectRes.headers.location).toBe(`/api/v1/docs/${role}/`);

      const htmlRes = await request(app).get(`/api/v1/docs/${role}/`);
      expect(htmlRes.status).toBe(200);
      expect(htmlRes.text).toContain('swagger-ui');

      const initRes = await request(app).get(`/api/v1/docs/${role}/swagger-ui-init.js`);
      expect(initRes.status).toBe(200);
      expect(initRes.text).toContain(`"openapi":`);
      if (role === 'user') {
        expect(initRes.text).toContain('"/cart/items"');
        expect(initRes.text).not.toContain('"/analytics/dashboard"');
      } else if (role === 'seller') {
        expect(initRes.text).toContain('"/sellers/me/orders"');
        expect(initRes.text).not.toContain('"/cart/items"');
      } else if (role === 'admin') {
        expect(initRes.text).toContain('"/analytics/dashboard"');
        expect(initRes.text).not.toContain('"/cart/items"');
      }
    }
  );
});
