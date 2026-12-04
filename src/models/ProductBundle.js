'use strict';

/**
 * models/ProductBundle.js — Curated Product Bundle / Combo Deal
 * ===============================================================
 */

const mongoose = require('mongoose');
const slugify  = require('slugify');

const BundleItemSchema = new mongoose.Schema(
  {
    product: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Product',
      required: true,
    },
    quantity: {
      type:    Number,
      default: 1,
      min:     1,
      max:     20,
    },
  },
  { _id: false }
);

const ProductBundleSchema = new mongoose.Schema(
  {
    name: {
      type:      String,
      required:  [true, 'Bundle name is required.'],
      trim:      true,
      minlength: 3,
      maxlength: 150,
    },

    slug: {
      type:      String,
      unique:    true,
      lowercase: true,
    },

    description: {
      type:      String,
      trim:      true,
      maxlength: 1500,
      default:   '',
    },

    items: {
      type:     [BundleItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length >= 2,
        message:   'A bundle must contain at least 2 products.',
      },
    },

    bundlePrice: {
      type:     Number,
      required: true,
      min:      [0.01, 'Bundle price must be positive.'],
    },

    seller: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },

    isPublished: {
      type:    Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

ProductBundleSchema.index({ slug: 1 }, { unique: true });
ProductBundleSchema.index({ isPublished: 1, createdAt: -1 });

ProductBundleSchema.pre('save', async function (next) {
  if (!this.isModified('name') && this.slug) return next();

  const base   = slugify(this.name, { lower: true, strict: true }) || 'bundle';
  let slug     = base;
  let counter  = 1;
  const Bundle = mongoose.model('ProductBundle');

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = await Bundle.findOne({ slug, _id: { $ne: this._id } }).select('_id');
    if (!existing) break;
    slug = `${base}-${counter++}`;
  }

  this.slug = slug;
  next();
});

const ProductBundle = mongoose.model('ProductBundle', ProductBundleSchema);
module.exports = ProductBundle;
