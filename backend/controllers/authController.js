const authService = require('../services/authService');
const ApiError = require('../utils/apiError');
const sendApiResponse = require('../utils/apiResponse');
const { ACCESS_SECONDS, REFRESH_SECONDS } = require('../utils/generateToken');

const REFRESH_COOKIE = 'winestore_refresh';

function cookieOptions() {
  return {
    path: '/api/auth',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.REFRESH_COOKIE_SECURE === 'true',
    sameSite: 'lax',
  };
}

function clearRefreshCookie(response) {
  response.clearCookie(REFRESH_COOKIE, cookieOptions());
}

function sendSession(response, { user, accessToken, refreshToken }, message, status = 200) {
  response.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOptions(), maxAge: REFRESH_SECONDS * 1000 });
  return sendApiResponse(response, status, {
    message,
    data: {
      user,
      role: user.role,
      redirectPath: user.role === 'admin' ? '/admin/dashboard' : '/',
      accessToken,
      expiresIn: ACCESS_SECONDS,
    },
  });
}

async function register(request, response) {
  return sendSession(response, await authService.register(request.input), 'Account created. You are signed in.', 201);
}

async function login(request, response) {
  return sendSession(response, await authService.login(request.input), 'Signed in.');
}

async function refresh(request, response) {
  try {
    return sendSession(response, await authService.refresh(request.cookies[REFRESH_COOKIE]), 'Session refreshed.');
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.statusCode)) clearRefreshCookie(response);
    throw error;
  }
}

async function logout(request, response) {
  await authService.logout(request.cookies[REFRESH_COOKIE]);
  clearRefreshCookie(response);
  return sendApiResponse(response, 200, { message: 'Signed out.' });
}

function me(request, response) {
  return sendApiResponse(response, 200, { message: 'Authenticated user.', data: request.user });
}

async function verifyEmail(request, response) {
  await authService.verifyEmail(request.input.token);
  return sendApiResponse(response, 200, { message: 'Email verified.' });
}

async function resendVerification(request, response) {
  await authService.resendVerification(request.input.email);
  return sendApiResponse(response, 200, { message: 'If the account can be verified, an email will be sent.' });
}

async function forgotPassword(request, response) {
  await authService.forgotPassword(request.input.email);
  return sendApiResponse(response, 200, { message: 'If the account is eligible, a reset email will be sent.' });
}

async function resetPassword(request, response) {
  await authService.resetPassword(request.input);
  clearRefreshCookie(response);
  return sendApiResponse(response, 200, { message: 'Password reset. Sign in again.' });
}

async function changePassword(request, response) {
  await authService.changePassword(request.user, request.authSessionId, request.input);
  clearRefreshCookie(response);
  return sendApiResponse(response, 200, { message: 'Password changed. Sign in again.' });
}

module.exports = {
  register, login, refresh, logout, me, verifyEmail, resendVerification, forgotPassword,
  resetPassword, changePassword, clearRefreshCookie,
};
