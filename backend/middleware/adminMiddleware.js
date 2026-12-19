const ApiError = require('../utils/apiError');

function adminMiddleware(request, _response, next) {
  if (!request.user) throw new ApiError(401, 'Authentication required.');
  if (request.user.role !== 'admin') throw new ApiError(403, 'Administrator access required.');
  next();
}

module.exports = adminMiddleware;
