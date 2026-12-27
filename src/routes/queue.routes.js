'use strict';

/**
 * routes/queue.routes.js — Admin BullMQ Queue & Logs Routes
 * ==========================================================
 * Mounted at /api/v1/queues
 */

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/authorize.middleware');
const { requireMfa } = require('../middleware/mfa.middleware');
const { auditLog } = require('../middleware/audit.middleware');
const { validate } = require('../middleware/validate.middleware');
const { generalLimiter } = require('../config/rateLimit');
const {
  listJobsQuerySchema,
  confirmBodySchema,
  retryFailedSchema,
  addManualJobSchema,
  metricsQuerySchema,
} = require('../validators/queue.validator');
const queueController = require('../controllers/queue.controller');

const router = express.Router();

router.use(generalLimiter);
router.use(protect, authorize('admin', 'super-admin'));
if (process.env.NODE_ENV === 'production') {
  router.use(requireMfa);
}

router.post('/board-session', auditLog('QUEUE_BOARD_SESSION'), queueController.createBoardSession);

router.get('/', queueController.getQueues);
router.get('/:queueName', queueController.getQueueSummary);
router.get('/:queueName/jobs', validate(listJobsQuerySchema, 'query'), queueController.getQueueJobs);
router.get('/:queueName/jobs/:jobId', queueController.getQueueJobById);
router.get('/:queueName/metrics', validate(metricsQuerySchema, 'query'), queueController.getQueueMetrics);
router.get('/:queueName/workers', queueController.getQueueWorkers);
router.get('/:queueName/schedulers', queueController.getQueueSchedulers);
router.get('/:queueName/failures/summary', queueController.getFailureSummary);

router.post(
  '/:queueName/jobs',
  authorize('super-admin'),
  validate(addManualJobSchema),
  auditLog('QUEUE_MANUAL_ADD_JOB'),
  queueController.addManualJob
);
router.post(
  '/:queueName/jobs/:jobId/retry',
  auditLog('QUEUE_RETRY_JOB'),
  queueController.retryQueueJob
);
router.post(
  '/:queueName/jobs/:jobId/promote',
  auditLog('QUEUE_PROMOTE_JOB'),
  queueController.promoteQueueJob
);
router.delete(
  '/:queueName/jobs/:jobId',
  authorize('super-admin'),
  validate(confirmBodySchema),
  auditLog('QUEUE_DELETE_JOB'),
  queueController.removeQueueJob
);

router.post(
  '/:queueName/retry-failed',
  validate(retryFailedSchema),
  auditLog('QUEUE_RETRY_FAILED_BULK'),
  queueController.retryFailedBulk
);
router.post('/:queueName/pause', auditLog('QUEUE_PAUSE'), queueController.pauseQueue);
router.post('/:queueName/resume', auditLog('QUEUE_RESUME'), queueController.resumeQueue);
router.post(
  '/:queueName/drain',
  authorize('super-admin'),
  validate(confirmBodySchema),
  auditLog('QUEUE_DRAIN'),
  queueController.drainQueue
);
router.post(
  '/:queueName/clean',
  authorize('super-admin'),
  validate(confirmBodySchema),
  auditLog('QUEUE_CLEAN'),
  queueController.cleanQueueJobs
);
router.post(
  '/:queueName/schedulers/:id/run-now',
  auditLog('QUEUE_SCHEDULER_RUN_NOW'),
  queueController.runSchedulerNow
);

module.exports = router;
