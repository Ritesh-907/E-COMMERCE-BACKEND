'use strict';

/**
 * routes/notification.routes.js — In-App Notification & Preferences Routes
 * ==========================================================================
 * Base path (mounted in index.js): /api/v1/notifications
 *
 * Static paths (/unread-count, /read-all, /preferences) MUST precede /:id.
 */

const express = require('express');

const notificationController = require('../controllers/notification.controller');
const { protect }            = require('../middleware/auth.middleware');
const { validate }           = require('../middleware/validate.middleware');
const {
  listNotificationsQuerySchema,
  updateNotificationPreferencesSchema,
} = require('../validators/notification.validator');

const router = express.Router();

router.use(protect);

// ── Preferences ───────────────────────────────────────────────────────────────

router
  .route('/preferences')
  .get(notificationController.getPreferences)
  .patch(
    validate(updateNotificationPreferencesSchema),
    notificationController.updatePreferences
  );

// ── Static collection actions ─────────────────────────────────────────────────

router.get('/unread-count', notificationController.getUnreadCount);
router.patch('/read-all', notificationController.markAllAsRead);

router
  .route('/')
  .get(
    validate(listNotificationsQuerySchema, 'query'),
    notificationController.getNotifications
  )
  .delete(notificationController.clearReadNotifications);

// ── Single notification actions ───────────────────────────────────────────────

router.patch('/:id/read', notificationController.markAsRead);
router.delete('/:id', notificationController.deleteNotification);

module.exports = router;
