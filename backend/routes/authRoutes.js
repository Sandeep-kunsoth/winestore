const { Router } = require('express');
const controller = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const csrfMiddleware = require('../middleware/csrfMiddleware');
const authRateLimit = require('../middleware/rateLimitMiddleware');
const validation = require('../validators/authValidator');

const router = Router();
const windowMs = 15 * 60 * 1000;
const credentialLimit = authRateLimit('login', 15, windowMs);
const registrationLimit = authRateLimit('register', 10, windowMs);
const passwordChangeLimit = authRateLimit('password-change', 8, windowMs);
const emailLimit = authRateLimit('account-email', 8, windowMs);
const codeLimit = authRateLimit('account-code', 15, windowMs);
const sessionLimit = authRateLimit('refresh', 30, windowMs);

router.use((_request, response, next) => {
  response.set('Cache-Control', 'no-store');
  next();
});

router.post('/register', registrationLimit, validation.register, controller.register);
router.post('/login', csrfMiddleware, credentialLimit, validation.login, controller.login);
router.post('/refresh', csrfMiddleware, sessionLimit, controller.refresh);
router.post('/logout', csrfMiddleware, controller.logout);
router.get('/me', authMiddleware, controller.me);
router.post('/verify-email', codeLimit, validation.verifyEmail, controller.verifyEmail);
router.post('/resend-verification', emailLimit, validation.emailRequest, controller.resendVerification);
router.post('/forgot-password', emailLimit, validation.emailRequest, controller.forgotPassword);
router.post('/reset-password', codeLimit, validation.resetPassword, controller.resetPassword);
router.patch('/change-password', passwordChangeLimit, authMiddleware, validation.changePassword, controller.changePassword);

module.exports = router;
