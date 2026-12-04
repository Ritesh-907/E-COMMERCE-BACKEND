'use strict';

/**
 * services/featureFlag.service.js — Feature Flag Evaluation & Management
 * =========================================================================
 */

const crypto       = require('crypto');
const FeatureFlag  = require('../models/FeatureFlag');
const cacheService = require('./cache.service');
const AppError     = require('../utils/AppError');

const FLAG_CACHE_PREFIX = 'ff:';
const FLAG_CACHE_TTL    = 60; // seconds

function computeUserBucket(key, userId) {
  const hash = crypto
    .createHash('sha256')
    .update(`${key}:${userId}`)
    .digest();
  return hash.readUInt16BE(0) % 100; // 0..99
}

function evaluateFlag(flag, user = null) {
  if (!flag) return true; // Default enabled if no override record exists
  if (!flag.enabled) return false;

  if (Array.isArray(flag.allowedRoles) && flag.allowedRoles.length > 0) {
    if (!user || !flag.allowedRoles.includes(user.role)) {
      return false;
    }
  }

  if (flag.rolloutPercentage < 100) {
    if (!user?._id) return false;
    const bucket = computeUserBucket(flag.key, user._id.toString());
    if (bucket >= flag.rolloutPercentage) return false;
  }

  return true;
}

async function getFlagByKey(key) {
  const cleanKey = String(key || '').trim().toLowerCase();
  return cacheService.remember(`${FLAG_CACHE_PREFIX}${cleanKey}`, FLAG_CACHE_TTL, async () =>
    FeatureFlag.findOne({ key: cleanKey }).lean()
  );
}

async function isFeatureEnabled(key, user = null) {
  const flag = await getFlagByKey(key);
  return evaluateFlag(flag, user);
}

async function setFeatureFlag(key, data, adminUserId = null) {
  const cleanKey = String(key || '').trim().toLowerCase();

  const update = {
    key:               cleanKey,
    name:              data.name || cleanKey,
    description:       data.description ?? '',
    enabled:           data.enabled !== undefined ? Boolean(data.enabled) : true,
    rolloutPercentage: data.rolloutPercentage !== undefined ? Number(data.rolloutPercentage) : 100,
    allowedRoles:      Array.isArray(data.allowedRoles) ? data.allowedRoles : [],
    updatedBy:         adminUserId,
  };

  const flag = await FeatureFlag.findOneAndUpdate(
    { key: cleanKey },
    { $set: update },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );

  await cacheService.del(`${FLAG_CACHE_PREFIX}${cleanKey}`);
  return flag;
}

async function listFlags(user = null, raw = false) {
  const flags = await FeatureFlag.find().sort({ key: 1 }).lean();
  if (raw) return flags;

  return flags.map((f) => ({
    key:         f.key,
    name:        f.name,
    description: f.description,
    enabled:     evaluateFlag(f, user),
  }));
}

async function deleteFlag(key) {
  const cleanKey = String(key || '').trim().toLowerCase();
  const deleted  = await FeatureFlag.findOneAndDelete({ key: cleanKey });
  if (!deleted) {
    throw new AppError(`Feature flag "${cleanKey}" not found.`, 404);
  }
  await cacheService.del(`${FLAG_CACHE_PREFIX}${cleanKey}`);
  return deleted;
}

module.exports = {
  isFeatureEnabled,
  setFeatureFlag,
  listFlags,
  deleteFlag,
  getFlagByKey,
};
