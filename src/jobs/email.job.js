"use strict";

/**
 * jobs/email.job.js — Async Email Queue & Worker (BullMQ + Redis)
 * ================================================================
 * Hardened with shared BullMQ Redis connection, Upstash-tuned worker
 * polling, rate limiting, priorities, deduplication, UnrecoverableError
 * handling, dead-letter queue routing, and graceful shutdown.
 */

const { Queue, Worker, UnrecoverableError } = require("bullmq");
const emailService = require("../services/email.service");
const logger = require("../utils/logger");
const {
  getBullMQConnectionOptions,
  getQueuePrefix,
  getTunedWorkerOptions,
  isQueueConnectionReady,
} = require("../config/bullmq");
const { moveToDeadLetterQueue } = require("./dlq.job");

const EMAIL_PRIORITY = {
  passwordReset: 1,
  verification: 1,
  securityAlert: 2,
  orderConfirm: 3,
  orderReceived: 3,
  orderStatus: 4,
  welcome: 5,
  backInStock: 7,
  priceDrop: 7,
  lowStock: 8,
  abandonedCart: 9,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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
      throw new UnrecoverableError(`Unknown email job type: "${type}"`);
  }
}

// ── 1. BullMQ Email Queue ──────────────────────────────────────────────────────

let emailQueue = null;

if (process.env.NODE_ENV !== "test") {
  emailQueue = new Queue("email-queue", {
    connection: getBullMQConnectionOptions(),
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
      const { type, to, data, requestId } = job.data;

      if (!to || !EMAIL_RE.test(String(to))) {
        await job.log(`Permanent failure: invalid recipient email "${to}"`);
        throw new UnrecoverableError(`Invalid recipient email: "${to}"`);
      }

      await job.updateProgress(10);
      await job.log(`Starting email dispatch type=${type} requestId=${requestId || "n/a"}`);

      logger.debug("Processing email job (BullMQ)", {
        jobId: job.id,
        type,
        requestId: requestId || null,
        attempt: job.attemptsMade + 1,
      });

      await job.updateProgress(50);
      const result = await dispatchEmail(type, data);
      await job.updateProgress(100);
      await job.log(`Email dispatched successfully (${type})`);

      return result;
    },
    getTunedWorkerOptions({
      concurrency: Number(process.env.EMAIL_WORKER_CONCURRENCY) || 5,
      limiter: {
        max: Number(process.env.EMAIL_RATE_LIMIT_MAX) || 20,
        duration: Number(process.env.EMAIL_RATE_LIMIT_DURATION_MS) || 1000,
      },
    })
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
      type: job.data?.type,
      requestId: job.data?.requestId || null,
    });
  });

  emailWorker.on("failed", async (job, err) => {
    logger.error("Email job failed (BullMQ)", {
      jobId: job?.id,
      type: job?.data?.type,
      requestId: job?.data?.requestId || null,
      attemptsMade: job?.attemptsMade,
      error: err.message,
    });

    const maxAttempts = job?.opts?.attempts || 1;
    if (job && (err instanceof UnrecoverableError || job.attemptsMade >= maxAttempts)) {
      await moveToDeadLetterQueue({
        originalQueue: "email-queue",
        job,
        error: err,
      });
    }
  });

  emailWorker.on("stalled", (jobId) => {
    logger.warn("Email job stalled (BullMQ)", { jobId, queue: "email-queue" });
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
 */
async function addEmailJob(type, to, data, opts = {}) {
  if (process.env.NODE_ENV === "test") {
    return null;
  }

  const requestId = opts.requestId || data?.requestId || null;
  const priority = opts.priority ?? EMAIL_PRIORITY[type] ?? 5;
  const jobOpts = { ...opts, priority };
  delete jobOpts.requestId;

  if (type === "abandonedCart" && data?.cart?._id && !jobOpts.deduplication) {
    jobOpts.deduplication = {
      id: `abandoned-cart-${data.cart._id}`,
      ttl: 24 * 60 * 60 * 1000,
    };
  }

  if (emailQueue) {
    try {
      const job = await emailQueue.add(
        "sendEmail",
        { type, to, data, requestId },
        jobOpts
      );
      logger.debug("Email job enqueued (BullMQ)", {
        jobId: job.id,
        type,
        priority,
        requestId,
        prefix: queuePrefix,
      });
      return job;
    } catch (err) {
      logger.warn("Failed to enqueue email job, falling back to direct send", {
        type,
        requestId,
        error: err.message,
      });
    }
  } else {
    logger.warn("Email queue not initialized, sending email directly", { type, requestId });
  }

  try {
    await dispatchEmail(type, data);
  } catch (err) {
    logger.error("Direct email fallback failed", {
      type,
      requestId,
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

async function closeEmailJob() {
  if (emailWorker) {
    await emailWorker.close();
    emailWorker = null;
  }
  if (emailQueue) {
    await emailQueue.close();
  }
}

module.exports = {
  emailQueue,
  emailWorker,
  addEmailJob,
  dispatchEmail,
  initEmailJob,
  startEmailWorker,
  closeEmailJob,
  getQueuePrefix,
};
