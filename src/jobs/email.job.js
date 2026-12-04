"use strict";

/**
 * jobs/email.job.js — Async Email Queue & Worker (BullMQ + Redis)
 * ================================================================
 * Separates Queue creation, Worker execution, and Bull Board monitoring.
 * Uses an isolated `prefix` (`BULLMQ_PREFIX` or `"bullmq"`) so local/v2
 * BullMQ queues never collide with legacy `bull` workers sharing Redis.
 *
 * Queue name : email-queue
 * Concurrency: 5 concurrent jobs
 * Retries    : 3 attempts with exponential backoff starting at 2 s
 */

const { Queue, Worker } = require("bullmq");
const emailService = require("../services/email.service");
const logger = require("../utils/logger");

// ── Redis Connection Parser for BullMQ ─────────────────────────────────────────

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

function getQueuePrefix() {
  return process.env.BULLMQ_PREFIX || "bullmq";
}

function isRedisReady() {
  try {
    const { redisClient } = require("../config/redis");
    return Boolean(redisClient && redisClient.status === "ready");
  } catch {
    return false;
  }
}

const connection = getRedisConnection();
const queuePrefix = getQueuePrefix();

// ── Shared Email Job Dispatcher ────────────────────────────────────────────────

async function dispatchEmail(type, data) {
  switch (type) {
    case "verification":
      return emailService.sendVerificationEmail(data.user, data.token);

    case "passwordReset":
      return emailService.sendPasswordResetEmail(data.user, data.token);

    case "orderReceived":
      return emailService.sendOrderReceived(data.user, data.order);

    case "orderConfirm":
      return emailService.sendOrderConfirmation(data.user, data.order);

    case "orderStatus":
      return emailService.sendOrderStatusUpdate(data.user, data.order);

    case "welcome":
      return emailService.sendWelcomeEmail(data.user);

    case "lowStock":
      return emailService.sendLowStockAlert(data.adminEmail, data.products);

    case "securityAlert":
      return emailService.sendSecurityAlertEmail(
        data.user,
        data.action,
        data.note
      );

    case "accountDeactivated":
      return emailService.sendAccountDeactivatedEmail(data.user);

    case "backInStock":
      return emailService.sendBackInStockEmail(data.user, data.product);

    case "priceDrop":
      return emailService.sendPriceDropEmail(
        data.user,
        data.product,
        data.oldPrice
      );

    case "abandonedCart":
      return emailService.sendAbandonedCartEmail(data.user, data.cart);

    default:
      throw new Error(`Unknown email job type: "${type}"`);
  }
}

// ── 1. BullMQ Email Queue ──────────────────────────────────────────────────────

let emailQueue = null;

if (process.env.NODE_ENV !== "test") {
  emailQueue = new Queue("email-queue", {
    connection,
    prefix: queuePrefix,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 2000,
      },
      removeOnComplete: {
        count: 500,
      },
      removeOnFail: {
        count: 1000,
      },
    },
  });
}

// ── 2. BullMQ Email Worker ─────────────────────────────────────────────────────

let emailWorker = null;

function startEmailWorker() {
  if (emailWorker || process.env.NODE_ENV === "test") return emailWorker;

  emailWorker = new Worker(
    "email-queue",
    async (job) => {
      const { type, to, data } = job.data;

      logger.debug("Processing email job (BullMQ)", {
        jobId: job.id,
        type,
        to,
        attempt: job.attemptsMade + 1,
      });

      return dispatchEmail(type, data);
    },
    {
      connection,
      prefix: queuePrefix,
      concurrency: 5,
      lockDuration: 30_000,
    }
  );

  emailWorker.on("ready", () => {
    logger.info("Email worker ready (BullMQ)", {
      queue: "email-queue",
      prefix: queuePrefix,
    });
  });

  emailWorker.on("completed", (job) => {
    logger.info("Email job completed (BullMQ)", {
      jobId: job.id,
      type: job.data.type,
      to: job.data.to,
    });
  });

  emailWorker.on("failed", (job, err) => {
    logger.error("Email job failed (BullMQ)", {
      jobId: job?.id,
      type: job?.data?.type,
      to: job?.data?.to,
      attemptsMade: job?.attemptsMade,
      error: err.message,
    });
  });

  emailWorker.on("error", (err) => {
    logger.error("Email worker connection error", { error: err.message });
  });

  return emailWorker;
}

// ── addEmailJob Helper ─────────────────────────────────────────────────────────

/**
 * Enqueue a transactional email in BullMQ, falling back to direct SMTP send
 * if Redis/BullMQ is unavailable so emails are never silently dropped.
 *
 * @param {string} type    — email type key
 * @param {string} to      — recipient email address
 * @param {object} data    — payload
 * @param {object} [opts]  — custom BullMQ job options
 * @returns {Promise<import('bullmq').Job|null>}
 */
async function addEmailJob(type, to, data, opts = {}) {
  if (process.env.NODE_ENV === "test") {
    return null;
  }

  if (emailQueue && isRedisReady()) {
    try {
      const job = await emailQueue.add(
        "sendEmail",
        { type, to, data },
        { ...opts }
      );
      logger.debug("Email job enqueued (BullMQ)", {
        jobId: job.id,
        type,
        to,
        prefix: queuePrefix,
      });
      return job;
    } catch (err) {
      logger.warn("Failed to enqueue email job, falling back to direct send", {
        type,
        to,
        error: err.message,
      });
    }
  } else {
    logger.warn("Redis queue not ready, sending email directly", { type, to });
  }

  try {
    await dispatchEmail(type, data);
  } catch (err) {
    logger.error("Direct email fallback failed", {
      type,
      to,
      error: err.message,
    });
  }
  return null;
}

function initEmailJob() {
  startEmailWorker();
  logger.info("BullMQ Email worker initialized", {
    queue: "email-queue",
    prefix: queuePrefix,
  });
}

module.exports = {
  emailQueue,
  emailWorker,
  addEmailJob,
  dispatchEmail,
  initEmailJob,
  startEmailWorker,
  getQueuePrefix,
};
