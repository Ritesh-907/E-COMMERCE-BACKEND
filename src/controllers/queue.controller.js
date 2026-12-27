'use strict';

/**
 * controllers/queue.controller.js — Admin BullMQ Queue & Job Logs Controller
 * =========================================================================
 * Full production control plane for inspecting, filtering, retrying,
 * pausing, draining, cleaning, and monitoring BullMQ queues.
 */

const { getQueueMap } = require('../jobs/registry');
const { MANUAL_JOB_WHITELIST } = require('../validators/queue.validator');
const { redactJobData } = require('../utils/redact');
const { signAccessToken } = require('../config/jwt');
const { issueTicket } = require('../services/boardTicket.service');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');

const VALID_STATUSES = ['waiting', 'active', 'completed', 'failed', 'delayed'];

function resolveQueue(queueName) {
  const map = getQueueMap();
  const getter = map[queueName];
  if (!getter) {
    throw new AppError(`Unknown queue: ${queueName}`, 404);
  }
  const queue = getter();
  if (!queue) {
    throw new AppError(`Queue "${queueName}" is not initialized in this environment.`, 503);
  }
  return queue;
}

async function buildQueueSummary(name, queue) {
  if (!queue) {
    return {
      name,
      available: false,
      isPaused: false,
      workerCount: 0,
      failureRate: 0,
      throughput: 0,
      counts: { waiting: 0, active: 0, completed: 0, failed: 0, delayed: 0, paused: 0 },
    };
  }

  try {
    const [counts, isPaused, workerCount, completedMetrics, failedMetrics] = await Promise.all([
      queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'),
      queue.isPaused(),
      typeof queue.getWorkersCount === 'function' ? queue.getWorkersCount().catch(() => 0) : 0,
      typeof queue.getMetrics === 'function' ? queue.getMetrics('completed', 0, 59).catch(() => null) : null,
      typeof queue.getMetrics === 'function' ? queue.getMetrics('failed', 0, 59).catch(() => null) : null,
    ]);

    const normalizedCounts = {
      waiting: counts.waiting || 0,
      active: counts.active || 0,
      completed: counts.completed || 0,
      failed: counts.failed || 0,
      delayed: counts.delayed || 0,
      paused: counts.paused || 0,
    };

    const completedHour = (completedMetrics?.data || []).reduce((a, b) => a + Number(b || 0), 0);
    const failedHour = (failedMetrics?.data || []).reduce((a, b) => a + Number(b || 0), 0);
    const metricTotal = completedHour + failedHour;
    const countTotal = normalizedCounts.completed + normalizedCounts.failed;

    const failureRate = metricTotal > 0
      ? Number(((failedHour / metricTotal) * 100).toFixed(2))
      : countTotal > 0
        ? Number(((normalizedCounts.failed / countTotal) * 100).toFixed(2))
        : 0;

    return {
      name,
      available: true,
      isPaused: Boolean(isPaused),
      workerCount: Number(workerCount) || 0,
      failureRate,
      throughput: completedMetrics?.meta?.count ?? completedHour,
      counts: normalizedCounts,
    };
  } catch (err) {
    return {
      name,
      available: false,
      error: err.message,
      isPaused: false,
      workerCount: 0,
      failureRate: 0,
      throughput: 0,
      counts: { waiting: 0, active: 0, completed: 0, failed: 0, delayed: 0, paused: 0 },
    };
  }
}

exports.getQueues = asyncHandler(async (_req, res) => {
  const map = getQueueMap();
  const summaries = await Promise.all(
    Object.entries(map).map(([name, getter]) => buildQueueSummary(name, getter()))
  );

  res.status(200).json({
    status: 'success',
    data: { queues: summaries },
  });
});

exports.getQueueSummary = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  const summary = await buildQueueSummary(queueName, queue);

  res.status(200).json({
    status: 'success',
    data: { queue: summary },
  });
});

exports.getQueueJobs = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);

  const statusParam = (req.query.status || 'all').toLowerCase();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const search = String(req.query.search || '').trim().toLowerCase();
  const nameFilter = String(req.query.name || '').trim().toLowerCase();
  const startMs = req.query.startDate ? new Date(req.query.startDate).getTime() : null;
  const endMs = req.query.endDate ? new Date(req.query.endDate).getTime() : null;
  const sortAsc = req.query.sort === 'asc';

  const types = statusParam === 'all'
    ? VALID_STATUSES
    : VALID_STATUSES.includes(statusParam)
      ? [statusParam]
      : VALID_STATUSES;

  const hasClientFilters = Boolean(search || nameFilter || startMs || endMs);
  const fetchStart = hasClientFilters ? 0 : (page - 1) * limit;
  const fetchEnd = hasClientFilters ? 499 : fetchStart + limit - 1;

  const [counts, rawJobs] = await Promise.all([
    queue.getJobCounts(...VALID_STATUSES, 'paused'),
    queue.getJobs(types, fetchStart, fetchEnd, sortAsc),
  ]);

  let filteredJobs = rawJobs;
  if (hasClientFilters) {
    filteredJobs = rawJobs.filter((job) => {
      if (search) {
        const idStr = String(job.id || '').toLowerCase();
        const nameStr = String(job.name || '').toLowerCase();
        if (!idStr.includes(search) && !nameStr.includes(search)) return false;
      }
      if (nameFilter && String(job.name || '').toLowerCase() !== nameFilter) {
        return false;
      }
      if (startMs && (job.timestamp || 0) < startMs) return false;
      if (endMs && (job.timestamp || 0) > endMs) return false;
      return true;
    });
  }

  const total = hasClientFilters
    ? filteredJobs.length
    : types.reduce((sum, key) => sum + (counts[key] || 0), 0);

  const pagedJobs = hasClientFilters
    ? filteredJobs.slice((page - 1) * limit, page * limit)
    : filteredJobs;

  const jobs = await Promise.all(
    pagedJobs.map(async (job) => {
      const [state, logResult] = await Promise.all([
        job.getState().catch(() => 'unknown'),
        queue.getJobLogs(job.id).catch(() => ({ logs: [], count: 0 })),
      ]);

      return {
        id: job.id,
        name: job.name,
        status: state,
        attemptsMade: job.attemptsMade || 0,
        maxAttempts: job.opts?.attempts || 1,
        progress: job.progress ?? 0,
        timestamp: job.timestamp || null,
        processedOn: job.processedOn || null,
        finishedOn: job.finishedOn || null,
        failedReason: job.failedReason || null,
        stacktrace: Array.isArray(job.stacktrace) ? job.stacktrace : [],
        data: redactJobData(job.data || {}),
        logs: Array.isArray(logResult?.logs) ? logResult.logs : [],
      };
    })
  );

  res.status(200).json({
    status: 'success',
    data: { queue: queueName, counts, jobs },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

exports.getQueueJobById = asyncHandler(async (req, res) => {
  const { queueName, jobId } = req.params;
  const queue = resolveQueue(queueName);

  const job = await queue.getJob(jobId);
  if (!job) {
    throw new AppError(`Job "${jobId}" not found in "${queueName}".`, 404);
  }

  const [state, logResult, dependencies] = await Promise.all([
    job.getState().catch(() => 'unknown'),
    queue.getJobLogs(job.id).catch(() => ({ logs: [] })),
    typeof job.getDependencies === 'function' ? job.getDependencies().catch(() => null) : null,
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      job: {
        id: job.id,
        name: job.name,
        status: state,
        data: redactJobData(job.data || {}),
        returnvalue: redactJobData(job.returnvalue ?? null),
        progress: job.progress ?? 0,
        attemptsMade: job.attemptsMade || 0,
        maxAttempts: job.opts?.attempts || 1,
        timestamp: job.timestamp || null,
        processedOn: job.processedOn || null,
        finishedOn: job.finishedOn || null,
        delay: job.delay || 0,
        priority: job.opts?.priority ?? 0,
        failedReason: job.failedReason || null,
        stacktrace: Array.isArray(job.stacktrace) ? job.stacktrace : [],
        logs: Array.isArray(logResult?.logs) ? logResult.logs : [],
        parent: job.parent || null,
        children: dependencies?.processed || dependencies?.unprocessed || null,
      },
    },
  });
});

exports.addManualJob = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  const allowedNames = MANUAL_JOB_WHITELIST[queueName] || [];
  const { name, data, delay, priority } = req.body;

  if (!allowedNames.includes(name)) {
    throw new AppError(
      `Job name "${name}" is not in the manual whitelist for "${queueName}". Allowed: ${allowedNames.join(', ') || 'none'}`,
      400
    );
  }

  const job = await queue.add(name, data || {}, {
    ...(delay !== undefined ? { delay } : {}),
    ...(priority !== undefined ? { priority } : {}),
  });

  res.status(201).json({
    status: 'success',
    message: `Job #${job.id} added to ${queueName}.`,
    data: { jobId: job.id, name: job.name },
  });
});

exports.retryQueueJob = asyncHandler(async (req, res) => {
  const { queueName, jobId } = req.params;
  const queue = resolveQueue(queueName);

  const job = await queue.getJob(jobId);
  if (!job) {
    throw new AppError(`Job "${jobId}" not found in "${queueName}".`, 404);
  }

  if (queueName === 'dead-letter-queue' && job.data?.originalQueue && job.data?.originalJobName) {
    const targetQueue = resolveQueue(job.data.originalQueue);
    const replayed = await targetQueue.add(job.data.originalJobName, job.data.data || {});
    await job.remove();
    return res.status(200).json({
      status: 'success',
      message: `DLQ job #${jobId} replayed to ${job.data.originalQueue} as #${replayed.id}.`,
      data: { replayedJobId: replayed.id, targetQueue: job.data.originalQueue },
    });
  }

  await job.retry();

  return res.status(200).json({
    status: 'success',
    message: `Job #${jobId} queued for retry.`,
  });
});

exports.promoteQueueJob = asyncHandler(async (req, res) => {
  const { queueName, jobId } = req.params;
  const queue = resolveQueue(queueName);

  const job = await queue.getJob(jobId);
  if (!job) {
    throw new AppError(`Job "${jobId}" not found in "${queueName}".`, 404);
  }

  await job.promote();

  res.status(200).json({
    status: 'success',
    message: `Job #${jobId} promoted to waiting.`,
  });
});

exports.removeQueueJob = asyncHandler(async (req, res) => {
  const { queueName, jobId } = req.params;
  const queue = resolveQueue(queueName);

  const job = await queue.getJob(jobId);
  if (!job) {
    throw new AppError(`Job "${jobId}" not found in "${queueName}".`, 404);
  }

  await job.remove();

  res.status(200).json({
    status: 'success',
    message: `Job #${jobId} removed from ${queueName}.`,
  });
});

exports.retryFailedBulk = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  const limit = Math.min(100, Math.max(1, Number(req.body?.limit) || 50));

  const failedJobs = await queue.getJobs(['failed'], 0, limit - 1, false);
  let retriedCount = 0;

  for (const job of failedJobs) {
    try {
      await job.retry();
      retriedCount += 1;
    } catch {
      // Skip jobs that cannot be retried
    }
  }

  res.status(200).json({
    status: 'success',
    message: `Retried ${retriedCount} failed job(s) in ${queueName}.`,
    data: { retriedCount, requestedLimit: limit },
  });
});

exports.pauseQueue = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  await queue.pause();
  res.status(200).json({ status: 'success', message: `Queue "${queueName}" paused.` });
});

exports.resumeQueue = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  await queue.resume();
  res.status(200).json({ status: 'success', message: `Queue "${queueName}" resumed.` });
});

exports.drainQueue = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  await queue.drain(true);
  res.status(200).json({ status: 'success', message: `Queue "${queueName}" drained.` });
});

exports.cleanQueueJobs = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);

  const status = req.body?.status === 'completed' ? 'completed' : 'failed';
  const removed = await queue.clean(0, 1000, status);

  res.status(200).json({
    status: 'success',
    message: `Cleaned ${removed.length} ${status} job(s) from ${queueName}.`,
    data: { removedCount: removed.length },
  });
});

exports.getQueueMetrics = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  const type = req.query.type === 'failed' ? 'failed' : 'completed';
  const range = req.query.range || '24h';

  const rangePoints = { '1h': 60, '24h': 1440, '7d': 10080 };
  const points = rangePoints[range] || 1440;

  const metrics = typeof queue.getMetrics === 'function'
    ? await queue.getMetrics(type, 0, points - 1)
    : { meta: { count: 0 }, data: [], count: 0 };

  res.status(200).json({
    status: 'success',
    data: { queue: queueName, type, range, metrics },
  });
});

exports.getQueueWorkers = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  const workers = typeof queue.getWorkers === 'function' ? await queue.getWorkers() : [];

  res.status(200).json({
    status: 'success',
    data: { queue: queueName, workers },
  });
});

exports.getQueueSchedulers = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  const schedulers = typeof queue.getJobSchedulers === 'function'
    ? await queue.getJobSchedulers(0, 100, true)
    : [];

  res.status(200).json({
    status: 'success',
    data: { queue: queueName, schedulers },
  });
});

exports.runSchedulerNow = asyncHandler(async (req, res) => {
  const { queueName, id } = req.params;
  const queue = resolveQueue(queueName);
  const schedulers = typeof queue.getJobSchedulers === 'function'
    ? await queue.getJobSchedulers(0, 100, true)
    : [];

  const target = schedulers.find((s) => s.id === id || s.key === id || s.name === id);
  if (!target) {
    throw new AppError(`Scheduler "${id}" not found in "${queueName}".`, 404);
  }

  const job = await queue.add(target.name || id, { task: id, triggeredManually: true });

  res.status(200).json({
    status: 'success',
    message: `Triggered scheduler "${id}" as job #${job.id}.`,
    data: { jobId: job.id },
  });
});

exports.getFailureSummary = asyncHandler(async (req, res) => {
  const { queueName } = req.params;
  const queue = resolveQueue(queueName);
  const failedJobs = await queue.getJobs(['failed'], 0, 499, false);

  const grouped = new Map();
  for (const job of failedJobs) {
    const reason = job.failedReason || 'Unknown failure';
    const existing = grouped.get(reason) || { failedReason: reason, count: 0, latestAt: null };
    existing.count += 1;
    const ts = job.finishedOn || job.timestamp || null;
    if (ts && (!existing.latestAt || ts > existing.latestAt)) {
      existing.latestAt = ts;
    }
    grouped.set(reason, existing);
  }

  const summary = Array.from(grouped.values()).sort((a, b) => b.count - a.count);

  res.status(200).json({
    status: 'success',
    data: { queue: queueName, summary },
  });
});

exports.createBoardSession = asyncHandler(async (req, res) => {
  const token = signAccessToken({
    id: req.user._id.toString(),
    role: req.user.role,
  });

  const { ticket, expiresIn } = await issueTicket({
    userId: req.user._id.toString(),
    role: req.user.role,
    email: req.user.email,
    accessToken: token,
  });

  res.status(201).json({
    status: 'success',
    data: { ticket, expiresIn, url: `/admin/queues?ticket=${ticket}` },
  });
});
