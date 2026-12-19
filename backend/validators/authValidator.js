const { body } = require('express-validator');
const validateBody = require('../middleware/validationMiddleware');
const { isStrongPassword } = require('../utils/passwordUtils');
const {
  emailField, fullNameField, mobileField, stateField, birthDateField, passwordField,
} = require('./userValidator');

function strongPassword(name) {
  return body(name).custom((value) => isStrongPassword(value)).withMessage(
    'Use at least 8 characters with uppercase, lowercase, a digit and a symbol, up to 72 UTF-8 bytes.',
  );
}

function confirmation(name) {
  return body('confirmPassword').custom((value, { req }) => (
    typeof value === 'string' && value === req.body[name]
  )).withMessage('Passwords must match.');
}

function actionToken() {
  return body('token').custom((value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value))
    .withMessage('Enter a valid verification or reset code.');
}

const register = validateBody([
  fullNameField(), emailField(), mobileField(), birthDateField(), stateField().optional({ values: 'falsy' }),
  strongPassword('password'), confirmation('password'),
  body('termsAccepted').custom((value) => value === true).withMessage('Accept the terms to continue.'),
]);

const login = validateBody([emailField(), passwordField('password')]);
const emailRequest = validateBody([emailField()]);
const verifyEmail = validateBody([actionToken()]);
const resetPassword = validateBody([actionToken(), strongPassword('password'), confirmation('password')]);
const changePassword = validateBody([
  passwordField('currentPassword'), strongPassword('newPassword'), confirmation('newPassword'),
]);

module.exports = { register, login, emailRequest, verifyEmail, resetPassword, changePassword };
