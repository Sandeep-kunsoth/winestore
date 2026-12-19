const ApiError = require('../utils/apiError');

function customerMiddleware(request, _response, next) {
  if (!request.user) throw new ApiError(401, 'Authentication required.');
  if (request.user.role !== 'customer') throw new ApiError(403, 'Customer access required.');
  next();
}

module.exports = customerMiddleware;
