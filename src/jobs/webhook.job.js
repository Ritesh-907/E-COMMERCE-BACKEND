"use strict";

/**
 * jobs/webhook.job.js — Async Outbound Webhook Delivery Queue & Worker (BullMQ)
 * =============================================================================
 * Handles reliable asynchronous webhook dispatches with exponential backoff
 * retries and concurrency control.
 */

const { Queue, Worker } = require("bullmq");
const logger = require("../utils/logger");
const { publishToRelayForge } = require("../services/relayforge.service");

function getRedisConnection() {
  const rawUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
  try {
    const parsed = new URL(rawUrl);
    return {
      host: parsed.hostname || "127.0.0.1",
      port: Number(parsed.port) || 6379,
      password: parsed.password || undefined,
      username: parsed.username || undefined,
      tls: rawUrl.startsWith("rediss://") ? {} : undefined,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    };
  } catch {
    return {
      host: "127.0.0.1",
      port: 6379,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    };
  }
}

const connection = getRedisConnection();
const queuePrefix = process.env.BULLMQ_PREFIX || "bullmq";

let webhookQueue = null;

if (process.env.NODE_ENV !== "test") {
  webhookQueue = new Queue("webhook-queue", {
    connection,
    prefix: queuePrefix,
    defaultJobOptions: {
      attempts: 5,
      backoff: {
        type: "exponential",
        delay: 3000,
      },
      removeOnComplete: {
        count: 1000,
      },
      removeOnFail: {
        count: 2000,
      },
    },
  });
}

let webhookWorker = null;

function startWebhookWorker() {
  if (webhookWorker || process.env.NODE_ENV === "test") {
    return webhookWorker;
  }

  const webhookService = require("../services/webhook.service");

  webhookWorker = new Worker(
    "webhook-queue",
    async (job) => {
      const { subscriptionId, event, payload } = job.data;
      if (subscriptionId === "relayforge") {
        return await publishToRelayForge(event, payload, `ecom:job:${job.id}`);
      }
      return await webhookService.deliverPayload({ subscriptionId, event, payload });
    },
    {
      connection,
      prefix: queuePrefix,
      concurrency: 10,
    }
  );

  webhookWorker.on("completed", (job) => {
    logger.debug("Webhook delivered successfully", {
      jobId: job.id,
      event: job.data?.event,
    });
  });

  webhookWorker.on("failed", (job, err) => {
    logger.warn("Webhook delivery attempt failed", {
      jobId: job.id,
      event: job.data?.event,
      attemptsMade: job.attemptsMade,
      error: err.message,
    });
  });

  return webhookWorker;
}

async function addWebhookJob(subscriptionId, event, payload, opts = {}) {
  if (process.env.NODE_ENV === "test" || !webhookQueue) {
    if (subscriptionId === "relayforge") {
      return await publishToRelayForge(event, payload, opts.jobId);
    }
    const webhookService = require("../services/webhook.service");
    return await webhookService.deliverPayload({ subscriptionId, event, payload });
  }

  try {
    const job = await webhookQueue.add(
      "dispatchWebhook",
      { subscriptionId, event, payload },
      { ...opts }
    );
    return job;
  } catch (err) {
    logger.error("Failed to enqueue webhook job, falling back to direct delivery", {
      subscriptionId,
      event,
      error: err.message,
    });
    const webhookService = require("../services/webhook.service");
    return await webhookService.deliverPayload({ subscriptionId, event, payload });
  }
}

module.exports = {
  webhookQueue,
  webhookWorker,
  startWebhookWorker,
  addWebhookJob,
};
