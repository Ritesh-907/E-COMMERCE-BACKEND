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
const { webhookQueue } = require("../jobs/webhook.job");
const { protect } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const { requireMfa } = require("../middleware/mfa.middleware");

function setupBullBoard(app) {
  if (process.env.NODE_ENV === "test") {
    return;
  }
  const queues = [];
  if (emailQueue) queues.push(new BullMQAdapter(emailQueue));
  if (webhookQueue) queues.push(new BullMQAdapter(webhookQueue));

  if (queues.length === 0) {
    return;
  }

  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath("/admin/queues");

  createBullBoard({
    queues,
    serverAdapter,
  });

  // Support ?token=<JWT> in browser address bar and persist as cookie for SPA assets
  app.use("/admin/queues", (req, res, next) => {
    if (req.query.token) {
      res.cookie("accessToken", req.query.token, {
        httpOnly: true,
        sameSite: "lax",
        maxAge: 24 * 60 * 60 * 1000,
      });
      req.headers.authorization = `Bearer ${req.query.token}`;
    }
    next();
  });

  const guards = [protect, authorize("admin", "super-admin")];
  if (process.env.NODE_ENV === "production") {
    guards.push(requireMfa);
  }

  // Mount with security guards
  app.use(
    "/admin/queues",
    ...guards,
    serverAdapter.getRouter()
  );
}

module.exports = {
  setupBullBoard,
};
