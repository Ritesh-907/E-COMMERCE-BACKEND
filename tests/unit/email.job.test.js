'use strict';

const emailService = require('../../src/services/email.service');
const emailJob     = require('../../src/jobs/email.job');

describe('Email Job & Service Pipeline', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    jest.restoreAllMocks();
  });

  it('isolates BullMQ queue prefix from legacy "bull" workers', () => {
    expect(emailJob.getQueuePrefix()).toBe(process.env.BULLMQ_PREFIX || 'bullmq');
    expect(emailJob.getQueuePrefix()).not.toBe('bull');
  });

  it('dispatches orderConfirm email directly when Redis/BullMQ queue is not ready', async () => {
    process.env.NODE_ENV = 'development';
    const sendSpy = jest
      .spyOn(emailService, 'sendOrderConfirmation')
      .mockResolvedValue({ messageId: 'msg_123' });

    const user  = { name: 'Alice', email: 'alice@example.com' };
    const order = {
      orderNumber:     'ORD-1001',
      totalPrice:      99.5,
      items:           [{ name: 'Headphones', quantity: 1, price: 99.5 }],
      shippingAddress: { street: '1 Main', city: 'LA', state: 'CA', zip: '90001', country: 'US' },
    };

    const job = await emailJob.addEmailJob('orderConfirm', user.email, { user, order });
    expect(job).toBeNull(); // Direct fallback when Redis is not ready
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).toHaveBeenCalledWith(user, order);
  });

  it('throws on missing SMTP_HOST so BullMQ retries failed email jobs instead of marking complete', async () => {
    const prevHost = process.env.SMTP_HOST;
    delete process.env.SMTP_HOST;

    await expect(
      emailService.sendOrderConfirmation(
        { name: 'Alice', email: 'alice@example.com' },
        { orderNumber: 'ORD-1002', totalPrice: 20, items: [] }
      )
    ).rejects.toThrow(/SMTP_HOST/i);

    if (prevHost !== undefined) process.env.SMTP_HOST = prevHost;
  });
});
