"use strict";

/**
 * controllers/auth.controller.js — Authentication Controller
 * ============================================================
 * Handles register, login, token refresh, logout,
 * Google OAuth callback, and all password/email flows.
 */

const crypto = require("crypto");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const authService = require("../services/auth.service");
const { addEmailJob } = require("../jobs/email.job");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const { successResponse, createdResponse } = require("../utils/response");
const { verifyRefreshToken, signAccessToken } = require("../config/jwt");
const { omitFields } = require("../utils/helpers");
const logger = require("../utils/logger");

// ── Cookie options ────────────────────────────────────────────────────────────

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

// ── Helper: issue tokens + send response ─────────────────────────────────────

async function sendTokenResponse(user, statusCode, req, res) {
  const clientDeviceId = req.headers['x-device-id'] || '';
  const { accessToken, refreshToken, session } = await authService.generateTokenPair(
    user._id,
    req.headers["user-agent"],
    req.ip,
    clientDeviceId,
  );

  res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);

  const safeUser = omitFields(user.toObject ? user.toObject() : user, [
    "password",
    "emailVerifyToken",
    "emailVerifyExpire",
    "passwordResetToken",
    "passwordResetExpire",
    "__v",
  ]);

  res.status(statusCode).json({
    success: true,
    accessToken,
    data: {
      user: safeUser,
      session: {
        id: session._id,
        deviceId: session.deviceId,
        deviceInfo: session.deviceInfo,
      },
    },
  });
}

// ── Helper: send verification email (non-blocking) ───────────────────────────

function dispatchVerificationEmail(user, rawToken) {
  addEmailJob("verification", user.email, { user, token: rawToken }).catch((err) => {
    logger.error("Failed to enqueue verification email", {
      userId: user._id,
      error: err.message,
    });
  });
}

// ── register ──────────────────────────────────────────────────────────────────

exports.register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const normalizedEmail = email.toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail }).select(
    "+emailVerifyExpire",
  );

  if (existing) {
    if (existing.isVerified) {
      throw new AppError("Email is already registered.", 400);
    }

    const tokenStillValid =
      existing.emailVerifyExpire &&
      existing.emailVerifyExpire.getTime() > Date.now();

    if (tokenStillValid) {
      throw new AppError(
        "Email is already registered. Please check your email or request a new verification link.",
        400,
      );
    }

    // Previous unverified registration expired — refresh credentials and issue a new verification token
    existing.name = name;
    existing.password = password;
    const rawToken = existing.getEmailVerifyToken();
    await existing.save();

    dispatchVerificationEmail(existing, rawToken);

    return createdResponse(
      res,
      null,
      "Verification token had expired; registration refreshed. Please check your email to verify your account.",
    );
  }

  const user = await User.create({ name, email: normalizedEmail, password });

  const rawToken = user.getEmailVerifyToken();
  await user.save({ validateBeforeSave: false });

  dispatchVerificationEmail(user, rawToken);

  createdResponse(
    res,
    null,
    "Registration successful. Please check your email to verify your account.",
  );
  });

// ── resendVerification ────────────────────────────────────────────────────────

exports.resendVerification = asyncHandler(async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() });

  // Generic response prevents email enumeration while issuing a fresh token for unverified accounts
  if (user && !user.isVerified && user.isActive) {
    const rawToken = user.getEmailVerifyToken();
    await user.save({ validateBeforeSave: false });
    dispatchVerificationEmail(user, rawToken);
    logger.info("Verification email re-sent", { userId: user._id, ip: req.ip });
  }

  successResponse(
    res,
    null,
    "If that email is registered and unverified, a new verification link has been sent.",
  );
});

// ── login ─────────────────────────────────────────────────────────────────────

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // Select password + mfaEnabled explicitly (both have select: false)
  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+password +mfaEnabled",
  );

  if (!user) {
    logger.warn("Failed login attempt – user not found", { email, ip: req.ip });
    throw new AppError("Invalid email or password.", 401);
  }

  if (user.googleId && !user.password) {
    throw new AppError(
      "This account was created using Google. Please sign in with Google.",
      400,
    );
  }

  // Use same message for not-found and wrong-password to prevent email enumeration
  if (!(await user.comparePassword(password))) {
    logger.warn("Failed login attempt – wrong password", { email, ip: req.ip });
    throw new AppError("Invalid email or password.", 401);
  }

  if (!user.isActive) {
    throw new AppError(
      "Your account has been deactivated. Please contact support.",
      403,
    );
  }

  if (!user.isVerified) {
    throw new AppError(
      "Please verify your email address before logging in.",
      403,
    );
  }

  // ── MFA check ────────────────────────────────────────────────────────────────
  // If the user has MFA enabled, do NOT issue a full session yet.
  // Instead return a short-lived mfaToken that the client must exchange at
  // POST /api/v1/mfa/verify with their TOTP code or backup code.
  if (user.mfaEnabled) {
    // Short-lived token (5 minutes), carries a mfaPending flag so the MFA
    // controller can distinguish it from a real access token.
    const mfaToken = signAccessToken({ id: user._id.toString(), mfaPending: true });

    logger.info("Login step-1 OK – MFA required", { userId: user._id, ip: req.ip });

    return res.status(200).json({
      success:    true,
      mfaRequired: true,
      mfaToken,
      message:    "MFA verification required. Submit your TOTP code to POST /api/v1/mfa/verify.",
    });
  }

  user.lastLogin = Date.now();
  await user.save({ validateBeforeSave: false });

  logger.info("User logged in", { userId: user._id, ip: req.ip });
  await sendTokenResponse(user, 200, req, res);
});

// ── refreshToken ──────────────────────────────────────────────────────────────

exports.refreshToken = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) throw new AppError("No refresh token provided.", 401);

  // Verify signature and decode
  const decoded = verifyRefreshToken(token); // throws AppError on failure

  // Check DB record: not revoked, not expired
  await authService.verifyAndGetRefreshToken(token);

  // Rotate: revoke old, issue new pair
  const clientDeviceId = req.headers['x-device-id'] || '';
  const { accessToken, refreshToken: newRefreshToken } =
    await authService.rotateRefreshToken(
      token,
      decoded.id,
      req.headers["user-agent"],
      req.ip,
      clientDeviceId,
    );

  res.cookie("refreshToken", newRefreshToken, COOKIE_OPTIONS);

  successResponse(res, { accessToken }, "Token refreshed.");
});

// ── logout ────────────────────────────────────────────────────────────────────

exports.logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken;

  if (token) {
    await authService.revokeToken(token).catch(() => {
      // Non-fatal: token may already be expired / not in DB
    });
  }

  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
  });

  successResponse(res, null, "Logged out successfully.");
});

// ── forgotPassword ────────────────────────────────────────────────────────────

exports.forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() });

  // Always respond the same way — don't reveal whether the email exists
  if (user) {
    const rawToken = user.getPasswordResetToken();
    await user.save({ validateBeforeSave: false });

    addEmailJob("passwordReset", user.email, { user, token: rawToken }).catch((err) => {
      logger.error("Failed to enqueue password reset email", {
        userId: user._id,
        error: err.message,
      });
    });
  }

  successResponse(
    res,
    null,
    "If that email is registered, a reset link has been sent.",
  );
});

// ── resetPassword ─────────────────────────────────────────────────────────────

exports.resetPassword = asyncHandler(async (req, res) => {
  const hashedToken = crypto
    .createHash("sha256")
    .update(req.params.token)
    .digest("hex");

  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpire: { $gt: Date.now() },
  });

  if (!user)
    throw new AppError("Password reset link is invalid or has expired.", 400);

  user.password = req.body.password;
  user.passwordResetToken = undefined;
  user.passwordResetExpire = undefined;
  await user.save(); // pre-save hook hashes the password

  // Revoke all refresh tokens to force re-login on all devices
  await authService.revokeAllUserTokens(user._id);

  logger.info("Password reset completed", { userId: user._id, ip: req.ip });

  // Auto-login: issue new token pair
  await sendTokenResponse(user, 200, req, res);
});

// ── verifyEmail ───────────────────────────────────────────────────────────────

exports.verifyEmail = asyncHandler(async (req, res) => {
  const hashedToken = crypto
    .createHash("sha256")
    .update(req.params.token)
    .digest("hex");

  const user = await User.findOne({
    emailVerifyToken: hashedToken,
    emailVerifyExpire: { $gt: Date.now() },
  });

  if (!user)
    throw new AppError("Verification link is invalid or has expired.", 400);

  user.isVerified = true;
  user.emailVerifyToken = undefined;
  user.emailVerifyExpire = undefined;
  await user.save({ validateBeforeSave: false });

  addEmailJob("welcome", user.email, { user }).catch(() => {}); // non-critical

  logger.info("Email verified", { userId: user._id });
  successResponse(
    res,
    null,
    "Email verified successfully. You can now log in.",
  );
});

// ── googleCallback ────────────────────────────────────────────────────────────
// req.user is populated by Passport GoogleStrategy before this runs

exports.googleCallback = asyncHandler(async (req, res) => {
  if (!req.user) throw new AppError("Google authentication failed.", 401);

  const clientDeviceId = req.headers['x-device-id'] || '';
  const { accessToken, refreshToken } = await authService.generateTokenPair(
    req.user._id,
    req.headers["user-agent"],
    req.ip,
    clientDeviceId,
  );

  res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);

  // Redirect to frontend with access token in query string
  // The frontend stores it in memory (NOT localStorage for security)
  // const redirectUrl = `${process.env.CLIENT_URL}/auth/success?token=${accessToken}`; //->> When creaet Frontend remove the comment
  // res.redirect(redirectUrl);// ->> Remove the comment
  res.status(200).json({
    status: "success",
    accessToken,
    user: req.user,
  });
});

// ── Session Management Endpoints ──────────────────────────────────────────────

/**
 * GET /api/v1/auth/sessions
 * List all active logged-in sessions for the current user.
 */
exports.getSessions = asyncHandler(async (req, res) => {
  const currentRefreshToken = req.cookies?.refreshToken || '';
  const sessions = await authService.getActiveSessions(req.user._id, currentRefreshToken);

  successResponse(res, { sessions }, 'Active sessions retrieved.');
});

/**
 * DELETE /api/v1/auth/sessions/:sessionId
 * Revoke/log out a specific session (e.g. lost device).
 */
exports.revokeSession = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;

  const revoked = await authService.revokeSession(sessionId, req.user._id);
  if (!revoked) {
    throw new AppError('Session not found or already revoked.', 404);
  }

  logger.info('Session revoked by user', { userId: req.user._id, sessionId });
  successResponse(res, null, 'Session revoked successfully.');
});

/**
 * DELETE /api/v1/auth/sessions
 * Revoke ALL sessions for the user (optional query ?keepCurrent=true).
 */
exports.revokeAllSessions = asyncHandler(async (req, res) => {
  const keepCurrent = req.query.keepCurrent === 'true';

  if (keepCurrent) {
    const currentRefreshToken = req.cookies?.refreshToken;
    if (!currentRefreshToken) {
      throw new AppError('Current session token not found in cookies.', 400);
    }
    const revokedCount = await authService.revokeOtherSessions(req.user._id, currentRefreshToken);
    return successResponse(
      res,
      { revokedCount },
      `Revoked ${revokedCount} other session(s). Your current session remains active.`
    );
  }

  await authService.revokeAllUserTokens(req.user._id);

  // Clear cookie since all sessions including current are revoked
  res.clearCookie('refreshToken', COOKIE_OPTIONS);

  logger.info('All sessions revoked by user', { userId: req.user._id });
  successResponse(res, null, 'All active sessions have been revoked. Please log in again.');
});
