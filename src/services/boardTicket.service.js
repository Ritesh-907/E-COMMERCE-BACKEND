'use strict';

/**
 * services/boardTicket.service.js — One-Time 60s Bull Board Ticket Store
 * ========================================================================
 * Replaces raw JWT query parameters (?token=...) with a single-use, 60-second
 * cryptographic ticket stored in Redis (with in-memory fallback).
 */

const crypto = require('crypto');
const cache = require('./cache.service');

const TICKET_TTL_SECONDS = 60;
const memoryTickets = new Map();

async function issueTicket({ userId, role, email, accessToken }) {
  const ticket = crypto.randomBytes(24).toString('hex');
  const payload = { userId, role, email, accessToken, issuedAt: Date.now() };
  const key = `bullboard:ticket:${ticket}`;

  await cache.set(key, payload, TICKET_TTL_SECONDS);
  if (memoryTickets.size > 200) memoryTickets.clear();
  memoryTickets.set(key, { payload, expiresAt: Date.now() + TICKET_TTL_SECONDS * 1000 });

  return { ticket, expiresIn: TICKET_TTL_SECONDS };
}

async function consumeTicket(ticket) {
  if (!ticket || typeof ticket !== 'string') return null;
  const key = `bullboard:ticket:${ticket}`;

  const redisPayload = await cache.get(key);
  if (redisPayload) {
    await cache.del(key);
    memoryTickets.delete(key);
    return redisPayload;
  }

  const mem = memoryTickets.get(key);
  if (mem) {
    memoryTickets.delete(key);
    if (mem.expiresAt > Date.now()) {
      return mem.payload;
    }
  }

  return null;
}

module.exports = {
  issueTicket,
  consumeTicket,
};
