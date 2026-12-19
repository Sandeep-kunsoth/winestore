const { body } = require('express-validator');
const { suppliedImageUrl } = require('../services/imageService');
const calculateAge = require('../utils/calculateAge');
const validateBody = require('../middleware/validationMiddleware');
const { MAX_PASSWORD_BYTES } = require('../utils/passwordUtils');

function emailField() {
  return body('email').isString().withMessage('Enter a valid email.').bail()
    .trim().toLowerCase().isLength({ max: 254 }).withMessage('Enter a valid email.').bail()
    .isEmail({ allow_utf8_local_part: false }).withMessage('Enter a valid email.');
}

function fullNameField() {
  return body('fullName').isString().withMessage('Enter your full name.').bail()
    .trim().isLength({ min: 2, max: 100 }).withMessage('Full name must be 2 to 100 characters.');
}

function mobileField() {
  return body('mobileNumber').isString().withMessage('Enter an Indian mobile number.').bail()
    .trim().matches(/^(?:\+91)?[6-9]\d{9}$/).withMessage('Enter an Indian mobile number.').bail()
    .customSanitizer((number) => number.startsWith('+91') ? number : '+91' + number);
}

function stateField() {
  return body('state').isString().withMessage('Enter your state or union territory.').bail()
    .trim().matches(/^[\p{L}][\p{L} .&'-]{1,79}$/u).withMessage('Enter a valid state or union territory.');
}

function birthDateField() {
  return body('dateOfBirth').custom((value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(date.getTime()) && date.getUTCFullYear() >= 1 &&
      date.toISOString().slice(0, 10) === value && calculateAge(date) !== null;
  }).withMessage('Enter a real birth date in YYYY-MM-DD format that is not in the future.')
    .bail().customSanitizer((value) => new Date(value + 'T00:00:00.000Z'));
}

function passwordField(name) {
  return body(name).custom((value) => (
    typeof value === 'string' && value.length > 0 && Buffer.byteLength(value) <= MAX_PASSWORD_BYTES
  )).withMessage('Enter a password of at most 72 UTF-8 bytes.');
}

const updateProfile = validateBody([
  fullNameField().optional(),
  mobileField().optional(),
  stateField().optional(),
  birthDateField().optional(),
  emailField().optional(),
  passwordField('currentPassword').optional(),
  body('profileImage').optional().custom((value) => {
    if (value === null) return true;
    if (typeof value !== 'string' || value.length > 2048) return false;
    const url = URL.parse(value);
    return url?.protocol === 'https:' && !url.username && !url.password && Boolean(suppliedImageUrl(url.href));
  }).withMessage('Profile image must be an HTTPS URL or null.'),
]);
const deactivateProfile = validateBody([passwordField('currentPassword')]);

module.exports = {
  emailField, fullNameField, mobileField, stateField, birthDateField, passwordField, updateProfile, deactivateProfile,
};
