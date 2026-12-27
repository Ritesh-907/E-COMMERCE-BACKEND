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
const { getRegisteredQueues } = require("../jobs/registry");
const { protect } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const { requireMfa } = require("../middleware/mfa.middleware");
const { consumeTicket } = require("../services/boardTicket.service");

function setupBullBoard(app) {
  if (process.env.NODE_ENV === "test") {
    return;
  }
  const queues = getRegisteredQueues()
    .filter((entry) => Boolean(entry.queue))
    .map((entry) => new BullMQAdapter(entry.queue));

  if (queues.length === 0) {
    return;
  }

  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath("/admin/queues");

  createBullBoard({
    queues,
    serverAdapter,
  });

  // Exchange one-time 60s ticket (?ticket=...) for an httpOnly cookie scoped to /admin/queues
  app.use("/admin/queues", async (req, res, next) => {
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    if (req.query.ticket) {
      try {
        const ticketData = await consumeTicket(String(req.query.ticket));
        if (ticketData?.accessToken) {
          res.cookie("accessToken", ticketData.accessToken, {
            httpOnly: true,
            sameSite: "lax",
            path: "/admin/queues",
            maxAge: 60 * 60 * 1000,
          });
          req.headers.authorization = `Bearer ${ticketData.accessToken}`;
        }
      } catch {
        // Fall through to standard auth guard
      }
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
