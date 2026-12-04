'use strict';

/**
 * events/product.events.js — Product Domain Event Emitter
 * =========================================================
 * Decouples product side-effects (cache invalidation, admin alerts,
 * wishlist notifications) from controllers and services.
 *
 * Events:
 *   product.created      — new product published
 *   product.outOfStock   — stock hit 0 (fired from order.service after decrement)
 *   product.backInStock  — stock replenished from 0 (fired from product.controller update)
 *   product.priceDropped — product price was reduced (fired from product.controller update)
 */

const { EventEmitter } = require('events');

const logger = require('../utils/logger');
const { NOTIFICATION_TYPE, PRODUCT_ALERT_TYPE } = require('../utils/enums');

// ── Lazy imports ──────────────────────────────────────────────────────────────

const getNotificationService = () => require('../services/notification.service');
const getCacheService        = () => require('../services/cache.service');
const getAddEmailJob         = () => require('../jobs/email.job').addEmailJob;

/**
 * Collect unique users from Wishlists and active ProductAlerts, send in-app
 * notifications and optional emails, and return triggered alert IDs.
 */
async function dispatchProductSubscribers({
  product,
  alertType,
  variantIds = [],
  newPrice = null,
  notificationPayload,
  emailType,
  emailDataBuilder,
  emailPrefKey,
}) {
  const Wishlist     = require('../models/Wishlist');
  const ProductAlert = require('../models/ProductAlert');

  const alertQuery = {
    product:   product._id,
    alertType,
    isActive:  true,
  };

  if (alertType === PRODUCT_ALERT_TYPE.BACK_IN_STOCK) {
    const variantFilter = [{ variantId: null }];
    if (variantIds.length > 0) {
      variantFilter.push({ variantId: { $in: variantIds } });
    }
    alertQuery.$or = variantFilter;
  }

  const [wishlists, alerts] = await Promise.all([
    Wishlist.find({ products: product._id })
      .populate('user', '_id name email notificationPreferences')
      .lean(),
    ProductAlert.find(alertQuery)
      .populate('user', '_id name email notificationPreferences')
      .lean(),
  ]);

  // Filter price-drop alerts by targetPrice when specified
  const matchingAlerts = alerts.filter((alert) => {
    if (
      alertType === PRODUCT_ALERT_TYPE.PRICE_DROP &&
      alert.targetPrice !== null &&
      alert.targetPrice !== undefined &&
      newPrice !== null
    ) {
      return newPrice <= alert.targetPrice;
    }
    return true;
  });

  // Deduplicate recipients by userId so a user doesn't get notified twice
  const recipientMap = new Map();
  for (const w of wishlists) {
    if (w.user?._id) recipientMap.set(w.user._id.toString(), w.user);
  }
  for (const a of matchingAlerts) {
    if (a.user?._id) recipientMap.set(a.user._id.toString(), a.user);
  }

  const recipients = Array.from(recipientMap.values());
  if (recipients.length === 0) return { recipientCount: 0, triggeredAlertIds: [] };

  const notificationService = getNotificationService();
  const addEmailJob         = getAddEmailJob();

  await Promise.all(
    recipients.map(async (user) => {
      await notificationService.createNotification({
        userId: user._id,
        ...notificationPayload,
      });

      const prefs = user.notificationPreferences || {};
      if (user.email && prefs.email !== false && prefs[emailPrefKey] !== false) {
        await addEmailJob(emailType, user.email, emailDataBuilder(user));
      }
    })
  );

  const triggeredAlertIds = matchingAlerts.map((a) => a._id);
  if (triggeredAlertIds.length > 0) {
    const updateDoc =
      alertType === PRODUCT_ALERT_TYPE.BACK_IN_STOCK
        ? { $set: { isActive: false, lastTriggeredAt: new Date() } }
        : { $set: { lastTriggeredAt: new Date() } };

    await ProductAlert.updateMany({ _id: { $in: triggeredAlertIds } }, updateDoc);
  }

  return { recipientCount: recipients.length, triggeredAlertIds };
}

// ── Emitter instance ──────────────────────────────────────────────────────────

const productEmitter = new EventEmitter();
productEmitter.setMaxListeners(20);

// ── product.created ───────────────────────────────────────────────────────────
// Fired by: product.controller.js → createProduct

productEmitter.on('product.created', async ({ product, seller }) => {
  // Bust the entire products cache so the new item appears in listings immediately
  try {
    await getCacheService().flush('cache:/api/v1/products*');
    logger.info('product.created: cache flushed', { productId: product._id });
  } catch (err) {
    logger.error('product.created: cache flush failed', {
      productId: product._id,
      error:     err.message,
    });
  }

  // If a seller (non-admin) created the product, notify admins for review
  if (seller && seller.role === 'seller') {
    try {
      const User = require('../models/User');
      const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();

      await Promise.all(
        admins.map((admin) =>
          getNotificationService().createNotification({
            userId:   admin._id,
            type:     NOTIFICATION_TYPE.SYSTEM,
            title:    'New Product Submitted',
            message:  `Seller "${seller.name}" submitted a new product: "${product.name}".`,
            link:     `/admin/products/${product._id}`,
            metadata: { productId: product._id, sellerId: seller._id },
          })
        )
      );
    } catch (err) {
      logger.error('product.created: admin notification failed', {
        productId: product._id,
        error:     err.message,
      });
    }
  }
});

// ── product.outOfStock ────────────────────────────────────────────────────────
// Fired by: services/order.service.js → decrementStock (when stock hits 0)

productEmitter.on('product.outOfStock', async ({ product }) => {
  // 1. Notify all admins
  try {
    const User   = require('../models/User');
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id email name').lean();

    await Promise.all(
      admins.map((admin) =>
        getNotificationService().createNotification({
          userId:   admin._id,
          type:     NOTIFICATION_TYPE.STOCK,
          title:    'Product Out of Stock',
          message:  `"${product.name}" (SKU: ${product.sku || product._id}) is now out of stock.`,
          link:     `/admin/products/${product._id}`,
          metadata: { productId: product._id, stock: 0 },
        })
      )
    );

    // Send low-stock alert email to admin list
    if (admins.length > 0) {
      await getAddEmailJob()('lowStock', admins[0].email, {
        adminEmail: admins[0].email,
        products:   [product],
      });
    }
  } catch (err) {
    logger.error('product.outOfStock: admin notification failed', {
      productId: product._id,
      error:     err.message,
    });
  }

  // 2. Bust product cache so out-of-stock status shows immediately
  try {
    await getCacheService().flush('cache:/api/v1/products*');
  } catch (err) {
    logger.error('product.outOfStock: cache flush failed', {
      productId: product._id,
      error:     err.message,
    });
  }
});

// ── product.backInStock ───────────────────────────────────────────────────────
// Fired by: product.controller.js → updateProduct (when stock goes from 0 to > 0)

productEmitter.on('product.backInStock', async ({ product, variantIds = [] }) => {
  // 1. Notify wishlist & ProductAlert subscribers
  try {
    const { recipientCount } = await dispatchProductSubscribers({
      product,
      alertType:  PRODUCT_ALERT_TYPE.BACK_IN_STOCK,
      variantIds,
      notificationPayload: {
        type:     NOTIFICATION_TYPE.STOCK,
        title:    'Back in Stock!',
        message:  `"${product.name}" you saved is back in stock. Grab it before it's gone!`,
        link:     `/products/${product.slug}`,
        metadata: { productId: product._id, variantIds },
      },
      emailType:        'backInStock',
      emailDataBuilder: (user) => ({ user, product }),
      emailPrefKey:     'stockAlerts',
    });

    if (recipientCount > 0) {
      logger.info('product.backInStock: notified subscribers', {
        productId: product._id,
        count:     recipientCount,
      });
    }
  } catch (err) {
    logger.error('product.backInStock: subscriber notification failed', {
      productId: product._id,
      error:     err.message,
    });
  }

  // 2. Bust product cache
  try {
    await getCacheService().flush('cache:/api/v1/products*');
  } catch (err) {
    logger.error('product.backInStock: cache flush failed', {
      productId: product._id,
      error:     err.message,
    });
  }
});

// ── product.priceDropped ──────────────────────────────────────────────────────
// Fired by: product.controller.js → updateProduct (when price decreases)
// Payload: { product, oldPrice }

productEmitter.on('product.priceDropped', async ({ product, oldPrice }) => {
  const discount    = oldPrice - product.price;
  const discountPct = Math.round((discount / oldPrice) * 100);

  // 1. Notify wishlist & ProductAlert subscribers
  try {
    const { recipientCount } = await dispatchProductSubscribers({
      product,
      alertType: PRODUCT_ALERT_TYPE.PRICE_DROP,
      newPrice:  product.price,
      notificationPayload: {
        type:     NOTIFICATION_TYPE.PROMO,
        title:    `Price Drop: ${discountPct}% off!`,
        message:  `"${product.name}" you saved dropped from $${oldPrice.toFixed(2)} to $${product.price.toFixed(2)}.`,
        link:     `/products/${product.slug}`,
        metadata: { productId: product._id, oldPrice, newPrice: product.price },
      },
      emailType:        'priceDrop',
      emailDataBuilder: (user) => ({ user, product, oldPrice }),
      emailPrefKey:     'promotions',
    });

    if (recipientCount > 0) {
      logger.info('product.priceDropped: notified subscribers', {
        productId: product._id,
        oldPrice,
        newPrice:  product.price,
        userCount: recipientCount,
      });
    }
  } catch (err) {
    logger.error('product.priceDropped: subscriber notification failed', {
      productId: product._id,
      error:     err.message,
    });
  }

  // 2. Bust product cache
  try {
    await getCacheService().flush('cache:/api/v1/products*');
  } catch (err) {
    logger.error('product.priceDropped: cache flush failed', {
      productId: product._id,
      error:     err.message,
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

module.exports = productEmitter;