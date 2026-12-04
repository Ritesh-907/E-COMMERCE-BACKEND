'use strict';

/**
 * models/FeatureFlag.js — Dynamic Feature Flag Schema
 * ======================================================
 */

const mongoose = require('mongoose');

const FeatureFlagSchema = new mongoose.Schema(
  {
    key: {
      type:      String,
      required:  true,
      unique:    true,
      lowercase: true,
      trim:      true,
      match:     [/^[a-z0-9_.-]+$/, 'Feature flag key must use lowercase alphanumeric, _, ., or - characters.'],
    },

    name: {
      type:     String,
      required: true,
      trim:     true,
      maxlength: 100,
    },

    description: {
      type:      String,
      trim:      true,
      maxlength: 500,
      default:   '',
    },

    enabled: {
      type:    Boolean,
      default: true,
    },

    rolloutPercentage: {
      type:    Number,
      default: 100,
      min:     0,
      max:     100,
    },

    allowedRoles: {
      type:    [String],
      default: [],
    },

    updatedBy: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

FeatureFlagSchema.index({ key: 1 }, { unique: true });

const FeatureFlag = mongoose.model('FeatureFlag', FeatureFlagSchema);
module.exports = FeatureFlag;
