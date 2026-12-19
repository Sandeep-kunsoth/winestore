const { createHash } = require('node:crypto');
const { Types } = require('mongoose');
const ApiError = require('../utils/apiError');

function text(max, { min = 1, pattern, transform = (value) => value } = {}) {
  return (value, field) => {
    if (typeof value !== 'string') throw new ApiError(400, `${field} must be a string.`);
    const normalized = transform(value.trim());
    if (normalized.length < min || normalized.length > max || (pattern && !pattern.test(normalized))) {
      throw new ApiError(400, `${field} has an invalid format or length.`);
    }
    return normalized;
  };
}

function number(min, max, integer = true) {
  return (value, field, fromString) => {
    const validText = integer ? /^\d{1,16}$/ : /^\d{1,16}(?:\.\d{1,10})?$/;
    if (fromString && typeof value === 'string' && validText.test(value)) value = Number(value);
    if (!Number.isFinite(value) || (integer && !Number.isSafeInteger(value)) || value < min || value > max) {
      throw new ApiError(400, `${field} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}.`);
    }
    return value;
  };
}

function boolean(value, field, fromString) {
  if (fromString && (value === 'true' || value === 'false')) return value === 'true';
  if (typeof value !== 'boolean') throw new ApiError(400, `${field} must be true or false.`);
  return value;
}

function oneOf(values) {
  return (value, field) => {
    if (!values.includes(value)) throw new ApiError(400, `${field} must be one of ${values.join(', ')}.`);
    return value;
  };
}

function objectId(value, field = 'id') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) throw new ApiError(400, `${field} must be a MongoDB ID.`);
  return new Types.ObjectId(value);
}

function validateId(request, _response, next) {
  request.catalogId = objectId(request.params.id);
  next();
}

const slug = text(120, { pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, transform: (value) => value.toLowerCase() });
const country = text(2, { pattern: /^[A-Z]{2}$/, transform: (value) => value.toUpperCase() });

function slugFromName(name, maximumLength = 120) {
  const normalized = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const result = normalized
    .replace(/[^a-z0-9]+/g, '-').slice(0, maximumLength).replace(/^-|-$/g, '');
  return result || `item-${createHash('sha256').update(name.normalize('NFKC').toLowerCase()).digest('hex').slice(0, 20)}`;
}

module.exports = { text, number, boolean, oneOf, objectId, validateId, slug, country, slugFromName };
