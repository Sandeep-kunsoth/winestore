const ApiError = require('../utils/apiError');

// Resolve the owner from an authenticated identity or a server-loaded record.
function ownershipMiddleware(getOwnerId, { unavailableMessage } = {}) {
  return (request, _response, next) => {
    if (!request.user) throw new ApiError(401, 'Authentication required.');
    const ownerId = getOwnerId(request);
    if (!ownerId || String(ownerId) !== String(request.user._id)) {
      if (unavailableMessage) throw new ApiError(404, unavailableMessage);
      throw new ApiError(403, 'You do not own this record.');
    }
    next();
  };
}

module.exports = ownershipMiddleware;
