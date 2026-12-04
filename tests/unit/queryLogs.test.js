const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  parseArgs,
  queryLogFiles,
  matchesTimeBounds,
  matchesStatus,
} = require('../../scripts/queryLogs');

describe('scripts/queryLogs CLI filtering', () => {
  let tmpDir;
  let sampleLogFile;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'query-logs-'));
    sampleLogFile = path.join(tmpDir, 'dev-access.log');

    const entries = [
      {
        timestamp: '2026-11-30T10:15:00.000+05:30',
        type: 'http_access',
        request: { method: 'GET', url: '/api/v1/products' },
        response: { statusCode: 200, durationMs: 12 },
      },
      {
        timestamp: '2026-12-04T17:53:27.309+05:30',
        type: 'http_access',
        request: { method: 'POST', url: '/api/v1/auth/login' },
        response: { statusCode: 200, durationMs: 45 },
      },
      {
        timestamp: '2026-12-04T17:58:36.836+05:30',
        type: 'http_access',
        request: { method: 'GET', url: '/api/v1/orders/123/invoice' },
        response: { statusCode: 401, durationMs: 7 },
      },
      {
        timestamp: '2026-12-04T18:20:05.100+05:30',
        type: 'http_access',
        request: { method: 'POST', url: '/api/v1/orders' },
        response: { statusCode: 500, durationMs: 88 },
      },
    ];

    fs.writeFileSync(
      sampleLogFile,
      entries.map((e) => JSON.stringify(e)).join('\n') + '\n',
      'utf8'
    );
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('filters by month (YYYY-MM)', () => {
    const res = queryLogFiles([sampleLogFile], parseArgs(['--month', '2026-12']));
    expect(res).toHaveLength(3);
    expect(res.every((e) => e.timestamp.startsWith('2026-12'))).toBe(true);
  });

  test('filters by exact date (YYYY-MM-DD)', () => {
    const res = queryLogFiles([sampleLogFile], parseArgs(['--date', '2026-11-30']));
    expect(res).toHaveLength(1);
    expect(res[0].request.url).toBe('/api/v1/products');
  });

  test('filters by time prefix and time range (--from / --to)', () => {
    const prefixMatch = queryLogFiles(
      [sampleLogFile],
      parseArgs(['--date', '2026-12-04', '--time', '17:53'])
    );
    expect(prefixMatch).toHaveLength(1);
    expect(prefixMatch[0].request.url).toBe('/api/v1/auth/login');

    const rangeMatch = queryLogFiles(
      [sampleLogFile],
      parseArgs(['--date', '2026-12-04', '--from', '17:50', '--to', '18:00'])
    );
    expect(rangeMatch).toHaveLength(2);
    expect(rangeMatch.map((r) => r.response.statusCode)).toEqual([200, 401]);
  });

  test('filters by status class (5xx), method, url, and tail', () => {
    expect(matchesStatus(503, '5xx')).toBe(true);
    expect(matchesStatus(404, '5xx')).toBe(false);
    expect(matchesTimeBounds('2026-12-04T17:53:27.309+05:30', '17:50', '18:00')).toBe(true);

    const errs = queryLogFiles([sampleLogFile], parseArgs(['--status', '5xx']));
    expect(errs).toHaveLength(1);
    expect(errs[0].request.url).toBe('/api/v1/orders');

    const tailed = queryLogFiles([sampleLogFile], parseArgs(['--month', '2026-12', '--tail', '1']));
    expect(tailed).toHaveLength(1);
    expect(tailed[0].response.statusCode).toBe(500);
  });
});
