'use strict';

/**
 * services/privacy.service.js — GDPR Data Export & Account Erasure
 * ===================================================================
 */

const User               = require('../models/User');
const Order              = require('../models/Order');
const Return             = require('../models/Return');
const Review             = require('../models/Review');
const Cart               = require('../models/Cart');
const Wishlist           = require('../models/Wishlist');
const Notification       = require('../models/Notification');
const RefreshToken       = require('../models/RefreshToken');
const ApiKey             = require('../models/ApiKey');
const Wallet             = require('../models/Wallet');
const WalletTransaction  = require('../models/WalletTransaction');
const LoyaltyAccount     = require('../models/LoyaltyAccount');
const LoyaltyTransaction = require('../models/LoyaltyTransaction');
const Subscription       = require('../models/Subscription');
const ProductAlert       = require('../models/ProductAlert');
const RecentlyViewed     = require('../models/RecentlyViewed');
const authService        = require('./auth.service');
const cacheService       = require('./cache.service');
const AppError           = require('../utils/AppError');
const { SUBSCRIPTION_STATUS } = require('../utils/enums');

const getSupportTicketModel = () => {
  try {
    return require('../models/SupportTicket');
  } catch {
    return null;
  }
};

/**
 * Compile a portable GDPR data export for the authenticated user.
 */
async function exportUserData(userId) {
  const Ticket = getSupportTicketModel();

  const [
    user,
    orders,
    returns,
    reviews,
    wishlist,
    wallet,
    walletTransactions,
    loyaltyAccount,
    loyaltyTransactions,
    subscriptions,
    notifications,
    alerts,
    tickets,
  ] = await Promise.all([
    User.findById(userId)
      .select('-password -emailVerifyToken -emailVerifyExpire -passwordResetToken -passwordResetExpire -mfaSecret -mfaBackupCodes -mfaTempSecret -__v')
      .lean(),
    Order.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Return.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Review.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Wishlist.findOne({ user: userId }).populate('products', 'name slug price').lean(),
    Wallet.findOne({ user: userId }).lean(),
    WalletTransaction.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    LoyaltyAccount.findOne({ user: userId }).lean(),
    LoyaltyTransaction.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Subscription.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Notification.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    ProductAlert.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Ticket ? Ticket.find({ user: userId }).sort({ createdAt: -1 }).lean() : Promise.resolve([]),
  ]);

  if (!user) {
    throw new AppError('User not found.', 404);
  }

  return {
    exportedAt: new Date().toISOString(),
    profile:    user,
    orders,
    returns,
    reviews,
    wishlist:   wishlist || { products: [] },
    wallet:     wallet || null,
    walletTransactions,
    loyaltyAccount: loyaltyAccount || null,
    loyaltyTransactions,
    subscriptions,
    notifications,
    productAlerts: alerts,
    supportTickets: tickets,
  };
}

/**
 * Perform GDPR-compliant account erasure: anonymizes PII on the User record
 * and historical Orders while revoking all tokens, API keys, and deleting
 * ephemeral user data.
 */
async function eraseUserAccount(userId, { currentPassword, confirm } = {}) {
  const user = await User.findById(userId).select('+password');
  if (!user) {
    throw new AppError('User not found.', 404);
  }

  if (user.isAnonymized) {
    throw new AppError('Account has already been erased.', 400);
  }

  if (user.password) {
    if (!currentPassword) {
      throw new AppError('Current password is required to erase your account.', 400);
    }
    const ok = await user.comparePassword(currentPassword);
    if (!ok) {
      throw new AppError('Current password is incorrect.', 401);
    }
  } else if (confirm !== 'ERASE') {
    throw new AppError('Confirmation token "ERASE" is required.', 400);
  }

  const anonymizedEmail = `deleted_${user._id.toString()}@anonymized.local`;

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        name:         'Deleted User',
        email:        anonymizedEmail,
        phone:        '',
        addresses:    [],
        avatar:       { url: '', public_id: null },
        isActive:     false,
        isVerified:   false,
        mfaEnabled:   false,
        isAnonymized: true,
        anonymizedAt: new Date(),
      },
      $unset: {
        googleId:       1,
        mfaSecret:      1,
        mfaBackupCodes: 1,
        mfaTempSecret:  1,
      },
    }
  );

  await authService.revokeAllUserTokens(user._id);
  cacheService.del(`user:${user._id}`).catch(() => {});

  await Promise.all([
    RefreshToken.deleteMany({ user: user._id }),
    ApiKey.updateMany({ user: user._id }, { $set: { isActive: false } }),
    Cart.deleteMany({ user: user._id }),
    Wishlist.deleteMany({ user: user._id }),
    Notification.deleteMany({ user: user._id }),
    ProductAlert.deleteMany({ user: user._id }),
    RecentlyViewed.deleteMany({ user: user._id }),
    Subscription.updateMany(
      { user: user._id, status: { $ne: SUBSCRIPTION_STATUS.CANCELLED } },
      { $set: { status: SUBSCRIPTION_STATUS.CANCELLED } }
    ),
    Order.updateMany(
      { user: user._id },
      {
        $set: {
          'shippingAddress.street': '[REDACTED]',
          'shippingAddress.phone':  '',
        },
      }
    ),
    Order.updateMany(
      { user: user._id, paymentResult: { $ne: null } },
      {
        $set: {
          'paymentResult.email_address': '',
        },
      }
    ),
  ]);

  return { anonymized: true, anonymizedEmail };
}

module.exports = {
  exportUserData,
  eraseUserAccount,
};
