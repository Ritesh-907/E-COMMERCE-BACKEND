'use strict';

/**
 * models/SellerProfile.js — Multi-Vendor Seller Storefront & KYC Profile
 * =========================================================================
 */

const mongoose = require('mongoose');
const slugify  = require('slugify');
const { SELLER_VERIFICATION_STATUS } = require('../utils/enums');

const SellerAddressSchema = new mongoose.Schema(
  {
    street:  { type: String, trim: true, default: '' },
    city:    { type: String, trim: true, default: '' },
    state:   { type: String, trim: true, default: '' },
    zip:     { type: String, trim: true, default: '' },
    country: { type: String, trim: true, default: 'US' },
  },
  { _id: false }
);

const SellerProfileSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'Seller profile must belong to a user.'],
      unique:   true,
    },

    storeName: {
      type:      String,
      required:  [true, 'Store name is required.'],
      trim:      true,
      minlength: [3,  'Store name must be at least 3 characters.'],
      maxlength: [80, 'Store name must not exceed 80 characters.'],
    },

    slug: {
      type:      String,
      unique:    true,
      lowercase: true,
    },

    description: {
      type:      String,
      trim:      true,
      maxlength: [2000, 'Store description must not exceed 2000 characters.'],
      default:   '',
    },

    supportEmail: {
      type:      String,
      trim:      true,
      lowercase: true,
      default:   '',
    },

    supportPhone: {
      type:    String,
      trim:    true,
      default: '',
    },

    logo: {
      url:       { type: String, default: '' },
      public_id: { type: String, default: null },
    },

    banner: {
      url:       { type: String, default: '' },
      public_id: { type: String, default: null },
    },

    businessAddress: {
      type:    SellerAddressSchema,
      default: () => ({}),
    },

    verificationStatus: {
      type:    String,
      enum:    Object.values(SELLER_VERIFICATION_STATUS),
      default: SELLER_VERIFICATION_STATUS.PENDING,
    },

    rejectionReason: {
      type:      String,
      trim:      true,
      maxlength: 500,
      default:   '',
    },

    verifiedAt: {
      type:    Date,
      default: null,
    },

    verifiedBy: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null,
    },

    // Platform commission percentage (e.g. 0.10 = 10%)
    commissionRate: {
      type:    Number,
      default: 0.10,
      min:     [0,   'Commission rate cannot be negative.'],
      max:     [0.5, 'Commission rate cannot exceed 50%.'],
    },

    // Optional Stripe Connect account ID (acct_...)
    stripeAccountId: {
      type:    String,
      trim:    true,
      default: null,
    },

    // Net earnings ledger summary
    payoutBalance: {
      type:    Number,
      default: 0,
      min:     [0, 'Payout balance cannot be negative.'],
    },

    totalEarnings: {
      type:    Number,
      default: 0,
      min:     0,
    },

    totalPaidOut: {
      type:    Number,
      default: 0,
      min:     0,
    },

    ratings: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count:   { type: Number, default: 0 },
    },
  },
  {
    timestamps: true,
    toJSON:     { virtuals: true },
    toObject:   { virtuals: true },
  }
);

SellerProfileSchema.index({ user: 1 }, { unique: true });
SellerProfileSchema.index({ slug: 1 }, { unique: true });
SellerProfileSchema.index({ verificationStatus: 1, createdAt: -1 });

// Auto-generate unique store slug when storeName changes
SellerProfileSchema.pre('save', async function (next) {
  if (!this.isModified('storeName') && this.slug) return next();

  const base         = slugify(this.storeName, { lower: true, strict: true }) || 'store';
  let slug           = base;
  let counter        = 1;
  const SellerModel  = mongoose.model('SellerProfile');

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = await SellerModel.findOne({
      slug,
      _id: { $ne: this._id },
    }).select('_id');
    if (!existing) break;
    slug = `${base}-${counter++}`;
  }

  this.slug = slug;
  next();
});

const SellerProfile = mongoose.model('SellerProfile', SellerProfileSchema);
module.exports = SellerProfile;
