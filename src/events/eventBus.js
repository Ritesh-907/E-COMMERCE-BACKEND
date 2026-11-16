"use strict";

/**
 * events/eventBus.js — Resilient Redis Pub/Sub & In-Memory Event Bus
 * ====================================================================
 * Connects distributed instances and microservices through Redis Pub/Sub
 * while falling back gracefully to EventEmitter when Redis is not available.
 *
 * Pattern:
 *   eventBus.publish('order.paid', { orderId, amount });
 *   eventBus.subscribe('order.paid', (payload) => { ... });
 */

const { EventEmitter } = require("events");
const logger = require("../utils/logger");

class EventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(50);
    this.redisPublisher = null;
    this.redisSubscriber = null;
    this.isDistributed = false;
    this.CHANNEL_PREFIX = "ecom:events:";
  }

  /**
   * Initialize Redis Pub/Sub connection for cross-instance messaging.
   */
  async initRedisPubSub() {
    try {
      const { redisClient } = require("../config/redis");
      if (redisClient && redisClient.status === "ready") {
        // ioredis requires separate dedicated connection instances for Pub & Sub
        this.redisPublisher = redisClient.duplicate();
        this.redisSubscriber = redisClient.duplicate();

        await Promise.all([
          this.redisPublisher.connect ? this.redisPublisher.connect() : Promise.resolve(),
          this.redisSubscriber.connect ? this.redisSubscriber.connect() : Promise.resolve(),
        ]);

        this.redisSubscriber.on("message", (channel, message) => {
          try {
            const eventName = channel.replace(this.CHANNEL_PREFIX, "");
            const payload = JSON.parse(message);
            // Emit locally to all registered handlers
            super.emit(eventName, payload);
          } catch (err) {
            logger.error("Failed to parse pub/sub message", { channel, error: err.message });
          }
        });

        this.isDistributed = true;
        logger.info("EventBus initialized with distributed Redis Pub/Sub");
      }
    } catch (err) {
      this.isDistributed = false;
      logger.warn("EventBus running in single-instance memory mode", { error: err.message });
    }
  }

  /**
   * Publish an event to all subscribers across all server instances.
   *
   * @param {string} event
   * @param {object} payload
   */
  publish(event, payload = {}) {
    if (this.isDistributed && this.redisPublisher && this.redisPublisher.status === "ready") {
      const channel = `${this.CHANNEL_PREFIX}${event}`;
      this.redisPublisher.publish(channel, JSON.stringify(payload)).catch((err) => {
        logger.warn("Redis publish failed, falling back to local emit", { event, error: err.message });
        super.emit(event, payload);
      });
    } else {
      // Local in-memory broadcast
      super.emit(event, payload);
    }
  }

  /**
   * Subscribe to an event across all server instances.
   *
   * @param {string} event
   * @param {Function} handler
   */
  subscribe(event, handler) {
    if (this.isDistributed && this.redisSubscriber && this.redisSubscriber.status === "ready") {
      const channel = `${this.CHANNEL_PREFIX}${event}`;
      this.redisSubscriber.subscribe(channel).catch((err) => {
        logger.warn("Redis subscribe failed", { channel, error: err.message });
      });
    }

    this.on(event, handler);
  }
}

const eventBus = new EventBus();

module.exports = eventBus;
