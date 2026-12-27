"use strict";

/**
 * jobs/webhook.job.js — Async Outbound Webhook Delivery Queue & Worker (BullMQ)
 * =============================================================================
 * Hardened with shared BullMQ Redis connection, Upstash-tuned worker
 * polling, rate limiting, UnrecoverableError on 4xx client errors,
 * dead-letter queue routing, job progress/logs, and graceful shutdown.
 */

const { Queue, Worker, UnrecoverableError } = require("bullmq");
const logger = require("../utils/logger");
const { publishToRelayForge } = require("../services/relayforge.service");
const {
  getBullMQConnectionOptions,
  getQueuePrefix,
  getTunedWorkerOptions,
} = require("../config/bullmq");
const { moveToDeadLetterQueue } = require("./dlq.job");

const queuePrefix = getQueuePrefix();
let webhookQueue = null;

if (process.env.NODE_ENV !== "test") {
  webhookQueue = new Queue("webhook-queue", {
    connection: getBullMQConnectionOptions(),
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

function isPermanentHttpFailure(err) {
  if (!err?.message) return false;
  const match = err.message.match(/HTTP (\d{3})/);
  if (!match) return false;
  const code = Number(match[1]);
  return code >= 400 && code < 500 && code !== 429;
}

function startWebhookWorker() {
  if (webhookWorker || process.env.NODE_ENV === "test") {
    return webhookWorker;
  }

  const webhookService = require("../services/webhook.service");

  webhookWorker = new Worker(
    "webhook-queue",
    async (job) => {
      const { subscriptionId, event, payload, requestId } = job.data;

      await job.updateProgress(10);
      await job.log(`Dispatching webhook event=${event} subscription=${subscriptionId} requestId=${requestId || "n/a"}`);

      try {
        let result;
        if (subscriptionId === "relayforge") {
          result = await publishToRelayForge(event, payload, `ecom:job:${job.id}`);
        } else {
          result = await webhookService.deliverPayload({ subscriptionId, event, payload });
        }
        await job.updateProgress(100);
        await job.log(`Webhook delivered (${event})`);
        return result;
      } catch (err) {
        if (isPermanentHttpFailure(err)) {
          await job.log(`Permanent 4xx failure, skipping retries: ${err.message}`);
          throw new UnrecoverableError(err.message);
        }
        throw err;
      }
    },
    getTunedWorkerOptions({
      concurrency: Number(process.env.WEBHOOK_WORKER_CONCURRENCY) || 10,
      limiter: {
        max: Number(process.env.WEBHOOK_RATE_LIMIT_MAX) || 50,
        duration: Number(process.env.WEBHOOK_RATE_LIMIT_DURATION_MS) || 1000,
      },
    })
  );

  webhookWorker.on("ready", () => {
    logger.info("Webhook worker ready (BullMQ)", {
      queue: "webhook-queue",
      prefix: queuePrefix,
    });
  });

  webhookWorker.on("completed", (job) => {
    logger.info("Webhook delivered successfully", {
      jobId: job.id,
      event: job.data?.event,
      requestId: job.data?.requestId || null,
    });
  });

  webhookWorker.on("failed", async (job, err) => {
    logger.warn("Webhook delivery attempt failed", {
      jobId: job?.id,
      event: job?.data?.event,
      requestId: job?.data?.requestId || null,
      attemptsMade: job?.attemptsMade,
      error: err.message,
    });

    const maxAttempts = job?.opts?.attempts || 1;
    if (job && (err instanceof UnrecoverableError || job.attemptsMade >= maxAttempts)) {
      await moveToDeadLetterQueue({
        originalQueue: "webhook-queue",
        job,
        error: err,
      });
    }
  });

  webhookWorker.on("stalled", (jobId) => {
    logger.warn("Webhook job stalled (BullMQ)", { jobId, queue: "webhook-queue" });
  });

  webhookWorker.on("error", (err) => {
    logger.error("Webhook worker connection error", { error: err.message });
  });

  return webhookWorker;
}

async function addWebhookJob(subscriptionId, event, payload, opts = {}) {
  const requestId = opts.requestId || null;
  const jobOpts = { ...opts };
  delete jobOpts.requestId;

  if (process.env.NODE_ENV === "test" || !webhookQueue) {
    if (subscriptionId === "relayforge") {
      return await publishToRelayForge(event, payload, jobOpts.jobId);
    }
    const webhookService = require("../services/webhook.service");
    return await webhookService.deliverPayload({ subscriptionId, event, payload });
  }

  try {
    const job = await webhookQueue.add(
      "dispatchWebhook",
      { subscriptionId, event, payload, requestId },
      jobOpts
    );
    return job;
  } catch (err) {
    logger.error("Failed to enqueue webhook job, falling back to direct delivery", {
      subscriptionId,
      event,
      requestId,
      error: err.message,
    });
    const webhookService = require("../services/webhook.service");
    return await webhookService.deliverPayload({ subscriptionId, event, payload });
  }
}

async function closeWebhookJob() {
  if (webhookWorker) {
    await webhookWorker.close();
    webhookWorker = null;
  }
  if (webhookQueue) {
    await webhookQueue.close();
  }
}

module.exports = {
  webhookQueue,
  webhookWorker,
  startWebhookWorker,
  addWebhookJob,
  closeWebhookJob,
};
