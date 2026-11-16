"use strict";

/**
 * config/bullBoard.js — BullMQ Visual Dashboard
 * ===============================================
 * Mounts Bull Board dashboard at `/admin/queues` for administrators.
 * Enables live inspection of active, waiting, completed, and failed jobs,
 * with one-click retry, pause, and clean capabilities.
 */

const { createBullBoard } = require("@bull-board/api");
const { BullMQAdapter } = require("@bull-board/api/bullMQAdapter");
const { ExpressAdapter } = require("@bull-board/express");
const { emailQueue } = require("../jobs/email.job");
const { protect } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const { requireMfa } = require("../middleware/mfa.middleware");

function setupBullBoard(app) {
  if (process.env.NODE_ENV === "test" || !emailQueue) {
    return;
  }
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath("/admin/queues");

  createBullBoard({
    queues: [new BullMQAdapter(emailQueue)],
    serverAdapter,
  });

  // Mount with security guards: authentication + admin role + mandatory MFA
  app.use(
    "/admin/queues",
    protect,
    authorize("admin", "super-admin"),
    requireMfa,
    serverAdapter.getRouter()
  );
}

module.exports = {
  setupBullBoard,
};
