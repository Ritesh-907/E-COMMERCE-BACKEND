'use strict';

/**
 * services/notification.service.js — In-App Notification Service
 * ================================================================
 * Creates notifications in MongoDB and delivers them in real-time
 * via Socket.IO. Socket delivery is non-fatal — the user may be offline.
 */

const Notification = require('../models/Notification');
const User         = require('../models/User');
const AppError     = require('../utils/AppError');
const logger       = require('../utils/logger');
const { NOTIFICATION_TYPE } = require('../utils/enums');

const DEFAULT_PREFERENCES = Object.freeze({
  inApp:        true,
  email:        true,
  orderUpdates: true,
  promotions:   true,
  stockAlerts:  true,
});

const TYPE_TO_PREF_KEY = Object.freeze({
  [NOTIFICATION_TYPE.ORDER]: 'orderUpdates',
  [NOTIFICATION_TYPE.PROMO]: 'promotions',
  [NOTIFICATION_TYPE.STOCK]: 'stockAlerts',
});

// Lazy import — sockets/index.js is initialised after this module loads
const getIO = () => {
  try {
    return require('../sockets/index').getIO();
  } catch {
    return null;
  }
};

const getCacheService = () => {
  try {
    return require('./cache.service');
  } catch {
    return null;
  }
};

// ── createNotification ────────────────────────────────────────────────────────

/**
 * Persist a notification and push it to the user's socket room,
 * respecting the user's notificationPreferences unless force=true.
 *
 * @param  {{
 *   userId:   string|ObjectId,
 *   type:     string,
 *   title:    string,
 *   message:  string,
 *   link?:    string,
 *   metadata?: object,
 *   force?:   boolean
 * }} payload
 * @returns {Promise<NotificationDocument|null>}
 */
async function createNotification({ userId, type, title, message, link, metadata, force = false }) {
  if (!force) {
    const userDoc = await User.findById(userId)
      .select('notificationPreferences')
      .lean();
    const prefs = { ...DEFAULT_PREFERENCES, ...(userDoc?.notificationPreferences || {}) };

    if (prefs.inApp === false) {
      return null;
    }

    const prefKey = TYPE_TO_PREF_KEY[type];
    if (prefKey && prefs[prefKey] === false) {
      return null;
    }
  }

  // 1. Persist to DB
  const notification = await Notification.create({
    user: userId,
    type,
    title,
    message,
    link:     link     || null,
    metadata: metadata || null,
  });

  // 2. Real-time delivery via Socket.IO (fire-and-forget)
  try {
    const io = getIO();
    if (io) {
      // Personal room: socket joins userId.toString() in sockets/index.js
      io.to(userId.toString()).emit('notification:new', {
        _id:       notification._id,
        type:      notification.type,
        title:     notification.title,
        message:   notification.message,
        link:      notification.link,
        isRead:    false,
        createdAt: notification.createdAt,
      });

      // Push updated unread count so the badge updates immediately
      const unreadCount = await Notification.getUnreadCount(userId);
      io.to(userId.toString()).emit('notification:count', { count: unreadCount });
    }
  } catch (err) {
    // Socket delivery failure is NOT fatal — user will see the notification
    // on next page load via HTTP or next socket reconnect
    logger.warn('createNotification: socket delivery failed', {
      userId,
      notificationId: notification._id,
      error:          err.message,
    });
  }

  return notification;
}

// ── markAsRead ────────────────────────────────────────────────────────────────

/**
 * Mark a single notification as read.
 * Guards against cross-user access by requiring both id and userId.
 *
 * @param  {string} notificationId
 * @param  {string} userId
 * @returns {Promise<NotificationDocument>}
 * @throws {AppError} 404 if not found or wrong user
 */
async function markAsRead(notificationId, userId) {
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, user: userId },
    { $set: { isRead: true } },
    { new: true }
  );

  if (!notification) {
    throw new AppError('Notification not found.', 404);
  }

  return notification;
}

// ── markAllAsRead ─────────────────────────────────────────────────────────────

/**
 * Mark all unread notifications for a user as read.
 *
 * @param  {string|ObjectId} userId
 * @returns {Promise<{ modifiedCount: number }>}
 */
async function markAllAsRead(userId) {
  const result = await Notification.markAllAsRead(userId);
  return { modifiedCount: result.modifiedCount };
}

// ── getUnreadCount ────────────────────────────────────────────────────────────

/**
 * @param  {string|ObjectId} userId
 * @returns {Promise<number>}
 */
async function getUnreadCount(userId) {
  return Notification.getUnreadCount(userId);
}

// ── getUserNotifications ──────────────────────────────────────────────────────

/**
 * Paginated notification list for a user.
 *
 * @param  {string|ObjectId} userId
 * @param  {number} [page=1]
 * @param  {number} [limit=20]
 * @returns {Promise<{
 *   notifications: NotificationDocument[],
 *   unreadCount:   number,
 *   total:         number,
 *   page:          number,
 *   totalPages:    number
 * }>}
 */
async function getUserNotifications(userId, page = 1, limit = 20, filters = {}) {
  const safePage  = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const skip      = (safePage - 1) * safeLimit;

  const query = { user: userId };
  if (filters.unreadOnly) {
    query.isRead = false;
  }
  if (filters.type) {
    query.type = filters.type;
  }

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),

    Notification.countDocuments(query),

    Notification.getUnreadCount(userId),
  ]);

  return {
    notifications,
    unreadCount,
    total,
    page:       safePage,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

// ── deleteNotification ────────────────────────────────────────────────────────

/**
 * Delete a single notification (user-initiated dismiss).
 * Guards against cross-user access.
 *
 * @param  {string} notificationId
 * @param  {string} userId
 * @returns {Promise<void>}
 * @throws {AppError} 404 if not found
 */
async function deleteNotification(notificationId, userId) {
  const notification = await Notification.findOneAndDelete({
    _id:  notificationId,
    user: userId,
  });

  if (!notification) {
    throw new AppError('Notification not found.', 404);
  }
}

// ── clearReadNotifications ────────────────────────────────────────────────────

/**
 * Delete all read notifications for a user.
 *
 * @param  {string|ObjectId} userId
 * @returns {Promise<{ deletedCount: number }>}
 */
async function clearReadNotifications(userId) {
  const result = await Notification.deleteMany({ user: userId, isRead: true });
  return { deletedCount: result.deletedCount || 0 };
}

// ── Notification Preferences ──────────────────────────────────────────────────

/**
 * Get the user's notification preferences with defaults applied.
 *
 * @param  {string|ObjectId} userId
 * @returns {Promise<object>}
 */
async function getPreferences(userId) {
  const user = await User.findById(userId)
    .select('notificationPreferences')
    .lean();

  if (!user) {
    throw new AppError('User not found.', 404);
  }

  return {
    ...DEFAULT_PREFERENCES,
    ...(user.notificationPreferences || {}),
  };
}

/**
 * Update one or more notification preference flags for a user.
 *
 * @param  {string|ObjectId} userId
 * @param  {object} updates
 * @returns {Promise<object>}
 */
async function updatePreferences(userId, updates) {
  const allowedKeys = Object.keys(DEFAULT_PREFERENCES);
  const setPayload  = {};

  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      setPayload[`notificationPreferences.${key}`] = Boolean(updates[key]);
    }
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: setPayload },
    { new: true, runValidators: true }
  )
    .select('notificationPreferences')
    .lean();

  if (!user) {
    throw new AppError('User not found.', 404);
  }

  const cache = getCacheService();
  if (cache) {
    cache.del(`user:${userId}`).catch(() => {});
  }

  return {
    ...DEFAULT_PREFERENCES,
    ...(user.notificationPreferences || {}),
  };
}

// ─────────────────────────────────────────────────────────────────────────────

module.exports = {
  createNotification,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
  getUserNotifications,
  deleteNotification,
  clearReadNotifications,
  getPreferences,
  updatePreferences,
};