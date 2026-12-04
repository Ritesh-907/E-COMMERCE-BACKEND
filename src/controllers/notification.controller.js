'use strict';

/**
 * controllers/notification.controller.js — Notification REST Handlers
 * =====================================================================
 */

const mongoose            = require('mongoose');
const notificationService = require('../services/notification.service');
const asyncHandler        = require('../utils/asyncHandler');
const AppError            = require('../utils/AppError');
const { successResponse } = require('../utils/response');

/**
 * GET /api/v1/notifications
 * List paginated notifications for the authenticated user.
 */
exports.getNotifications = asyncHandler(async (req, res) => {
  const page       = parseInt(req.query.page, 10)  || 1;
  const limit      = parseInt(req.query.limit, 10) || 20;
  const unreadOnly = req.query.unreadOnly === 'true' || req.query.unreadOnly === true;
  const type       = req.query.type || undefined;

  const result = await notificationService.getUserNotifications(
    req.user._id,
    page,
    limit,
    { unreadOnly, type }
  );

  successResponse(res, result);
});

/**
 * GET /api/v1/notifications/unread-count
 * Return unread notification badge count for the authenticated user.
 */
exports.getUnreadCount = asyncHandler(async (req, res) => {
  const unreadCount = await notificationService.getUnreadCount(req.user._id);
  successResponse(res, { unreadCount });
});

/**
 * PATCH /api/v1/notifications/read-all
 * Mark all notifications as read for the authenticated user.
 */
exports.markAllAsRead = asyncHandler(async (req, res) => {
  const { modifiedCount } = await notificationService.markAllAsRead(req.user._id);
  successResponse(res, { modifiedCount }, 'All notifications marked as read.');
});

/**
 * PATCH /api/v1/notifications/:id/read
 * Mark a single notification as read.
 */
exports.markAsRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid notification ID.', 400);
  }

  const notification = await notificationService.markAsRead(
    req.params.id,
    req.user._id
  );

  successResponse(res, { notification }, 'Notification marked as read.');
});

/**
 * DELETE /api/v1/notifications/:id
 * Delete a single notification.
 */
exports.deleteNotification = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid notification ID.', 400);
  }

  await notificationService.deleteNotification(req.params.id, req.user._id);
  successResponse(res, null, 'Notification deleted.');
});

/**
 * DELETE /api/v1/notifications
 * Clear all read notifications for the authenticated user.
 */
exports.clearReadNotifications = asyncHandler(async (req, res) => {
  const { deletedCount } = await notificationService.clearReadNotifications(
    req.user._id
  );
  successResponse(res, { deletedCount }, 'Read notifications cleared.');
});

/**
 * GET /api/v1/notifications/preferences
 * Get the authenticated user's notification preferences.
 */
exports.getPreferences = asyncHandler(async (req, res) => {
  const preferences = await notificationService.getPreferences(req.user._id);
  successResponse(res, { preferences });
});

/**
 * PATCH /api/v1/notifications/preferences
 * Update the authenticated user's notification preferences.
 */
exports.updatePreferences = asyncHandler(async (req, res) => {
  const preferences = await notificationService.updatePreferences(
    req.user._id,
    req.body
  );
  successResponse(res, { preferences }, 'Notification preferences updated.');
});
