const { STATUS_CODES } = require('node:http');
const ApiError = require('../utils/apiError');
const sendApiResponse = require('../utils/apiResponse');

const bodyErrorMessages = new Map([
  ['entity.parse.failed', 'Malformed JSON request body.'],
  ['entity.too.large', 'Request body is too large.'],
]);

function errorMiddleware(error, _request, response, next) {
  if (response.headersSent) {
    return next(error);
  }

  if (error.code === 11000) {
    return sendApiResponse(response, 409, { message: 'A record already exists with the same unique identifier.' });
  }
  if (error.name === 'VersionError') {
    return sendApiResponse(response, 409, { message: 'This record changed during the request. Reload it and try again.' });
  }
  if (error.name === 'ValidationError' && error.errors) {
    return sendApiResponse(response, 400, { message: `Invalid fields: ${Object.keys(error.errors).join(', ')}.` });
  }

  const status = error.statusCode ?? error.status;
  const statusCode = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
  if (statusCode >= 500) {
    if (!(error instanceof ApiError)) console.error('Request failed.', error.name);
    return sendApiResponse(response, statusCode, {
      message: error instanceof ApiError ? error.message : STATUS_CODES[statusCode] ?? 'Internal Server Error',
    });
  }

  const message = error instanceof ApiError
    ? error.message
    : bodyErrorMessages.get(error.type) ?? STATUS_CODES[statusCode] ?? 'Request failed.';

  return sendApiResponse(response, statusCode, { message });
}

module.exports = errorMiddleware;
