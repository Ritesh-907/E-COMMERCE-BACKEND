'use strict';

/**
 * jobs/subscription.job.js — Scheduled Auto-Reorder Subscription Runner
 * =======================================================================
 */

const cron                = require('node-cron');
const subscriptionService = require('../services/subscription.service');
const logger              = require('../utils/logger');

function initSubscriptionJob() {
  // Run every hour to process due subscription renewals
  cron.schedule(
    '0 * * * *',
    () => {
      subscriptionService.processDueSubscriptions().catch((err) => {
        logger.error('processDueSubscriptions cron failed', { error: err.message });
      });
    },
    { timezone: 'UTC' }
  );

  logger.info('Subscription renewal job initialized (hourly)');
}

module.exports = {
  initSubscriptionJob,
  processDueSubscriptions: subscriptionService.processDueSubscriptions,
};
