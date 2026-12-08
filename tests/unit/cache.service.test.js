'use strict';

const redisConfig = require('../../src/config/redis');
const cacheService = require('../../src/services/cache.service');
const { invalidateCache } = require('../../src/middleware/cache.middleware');

describe('Cache Service — keyPrefix flush behavior', () => {
  const originalClient = redisConfig.redisClient;

  afterEach(() => {
    redisConfig.redisClient = originalClient;
    jest.restoreAllMocks();
  });

  it('strips ioredis keyPrefix from SCAN results before calling del()', async () => {
    const mockClient = {
      status: 'ready',
      options: { keyPrefix: 'ec:' },
      scan: jest
        .fn()
        .mockResolvedValueOnce(['0', ['ec:cache:/api/v1/products?page=1', 'ec:cache:/api/v1/products?limit=20']]),
      del: jest.fn().mockResolvedValue(2),
    };
    redisConfig.redisClient = mockClient;

    await cacheService.flush('cache:/api/v1/products*');

    expect(mockClient.scan).toHaveBeenCalledWith(
      '0',
      'MATCH',
      'ec:cache:/api/v1/products*',
      'COUNT',
      100
    );
    expect(mockClient.del).toHaveBeenCalledWith([
      'cache:/api/v1/products?page=1',
      'cache:/api/v1/products?limit=20',
    ]);
  });

  it('invalidateCache delegates to cacheService.flush cleanly', async () => {
    const flushSpy = jest.spyOn(cacheService, 'flush').mockResolvedValue();

    await invalidateCache('cache:/api/v1/categories*');

    expect(flushSpy).toHaveBeenCalledWith('cache:/api/v1/categories*');
  });
});
