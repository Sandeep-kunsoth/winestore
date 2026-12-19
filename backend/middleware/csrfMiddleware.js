const ApiError = require('../utils/apiError');
const { allowedOrigins } = require('../config/environment');

function csrfMiddleware(request, _response, next) {
  const origin = request.get('Origin');
  if (!origin || !allowedOrigins().includes(origin) ||
      request.get('X-CSRF-Protection') !== '1') {
    throw new ApiError(403, 'The request origin or CSRF header is invalid.');
  }
  next();
}

module.exports = csrfMiddleware;
