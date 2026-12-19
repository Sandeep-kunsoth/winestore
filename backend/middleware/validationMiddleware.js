const { checkExact, matchedData, validationResult } = require('express-validator');
const ApiError = require('../utils/apiError');

function validateBody(chains) {
  return [
    (request, _response, next) => {
      if (!request.is('application/json')) throw new ApiError(415, 'Use an application/json request body.');
      if (!request.body || Array.isArray(request.body) || typeof request.body !== 'object') {
        throw new ApiError(400, 'The request body must be a JSON object.');
      }
      next();
    },
    checkExact(chains, { locations: ['body'], message: 'The request contains an unsupported field.' }),
    (request, _response, next) => {
      const errors = validationResult(request);
      if (!errors.isEmpty()) {
        throw new ApiError(400, [...new Set(errors.array().map((error) => error.msg))].join(' '));
      }
      request.input = matchedData(request, { locations: ['body'] });
      next();
    },
  ];
}

module.exports = validateBody;
module.exports.validateInput = function validateInput(fields, { required = [], multipart = false } = {}) {
  return (request, _response, next) => {
    const form = Boolean(multipart && request.is('multipart/form-data'));
    if (!form && !request.is('application/json')) throw new ApiError(415, 'Use an application/json request body.');
    const { body } = request;
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new ApiError(400, 'The request body must be an object.');
    for (const key of Object.keys(body)) {
      if (!Object.hasOwn(fields, key)) throw new ApiError(400, 'The request contains an unsupported field.');
    }
    for (const key of required) {
      if (!Object.hasOwn(body, key)) throw new ApiError(400, `${key} is required.`);
    }
    request.input = Object.fromEntries(Object.entries(body).map(([key, value]) => [key, fields[key](value, key, form)]));
    if (!Object.keys(request.input).length && !request.files?.length) throw new ApiError(400, 'Provide at least one field or image.');
    next();
  };
};
