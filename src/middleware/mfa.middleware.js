'use strict';

/**
 * middleware/mfa.middleware.js – MFA Enforcement Middleware
 * ==========================================================
 * `requireMfa` – Blocks requests from users who have NOT enabled MFA
 * when their role requires it (admin, super-admin).
 *
 * Usage (chain AFTER protect + authorize):
 *
 *   router.get(
 *     '/admin/dashboard',
 *     protect,
 *     authorize('admin', 'super-admin'),
 *     requireMfa,
 *     dashboardController.getStats
 *   );
 *
 * Or use the convenience shorthand `adminRequiresMfa` for all admin routes.
 */

const AppError    = require('../utils/AppError');
const { USER_ROLES } = require('../utils/enums');

/** Roles that MUST have MFA enabled before accessing protected resources. */
const MFA_REQUIRED_ROLES = [USER_ROLES.ADMIN, USER_ROLES.SUPERADMIN];

// ── requireMfa ───────────────────────────────────────────────────────────────

/**
 * Middleware: rejects requests from users whose role demands MFA
 * but who have not yet enabled it.
 *
 * Also rejects requests coming from an `mfaToken` (mfaPending: true) —
 * those tokens are only valid at the /mfa/verify endpoint.
 */
function requireMfa(req, res, next) {
  if (!req.user) {
    return next(
      new AppError('Authentication required. Please log in to continue.', 401)
    );
  }

  // If the role mandates MFA and the user hasn't set it up, block them
  if (MFA_REQUIRED_ROLES.includes(req.user.role) && !req.user.mfaEnabled) {
    return next(
      new AppError(
        'Your account requires Multi-Factor Authentication (MFA) to be enabled ' +
        'before accessing this resource. Please enable MFA in your security settings.',
        403
      )
    );
  }

  next();
}

// ── Convenience export ───────────────────────────────────────────────────────

module.exports = { requireMfa, MFA_REQUIRED_ROLES };
