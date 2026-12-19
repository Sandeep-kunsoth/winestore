const { isEligible } = require('../services/ageVerificationService');
const ApiError = require('../utils/apiError');

async function ageMiddleware(request, _response, next) {
  if (!request.user) throw new ApiError(401, 'Authentication required.');
  if (!await isEligible(request.user)) {
    throw new ApiError(403, 'Age or regional eligibility could not be verified.');
  }
  next();
}

module.exports = ageMiddleware;
