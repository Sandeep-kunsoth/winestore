const User = require('../models/User');
const ApiError = require('../utils/apiError');
const { verifyToken } = require('../utils/generateToken');

async function authMiddleware(request, _response, next) {
  const authorization = request.get('Authorization') ?? '';
  const token = /^Bearer ([^\s]+)$/i.exec(authorization)?.[1];
  if (!token) throw new ApiError(401, 'A bearer access token is required.');

  const claims = verifyToken(token, 'access');
  const user = await User.findOne({
    _id: claims.sub,
    refreshSessions: { $elemMatch: { id: claims.sid, expiresAt: { $gt: new Date() } } },
  });

  if (!user) throw new ApiError(401, 'The session is no longer active.');
  if (user.status !== 'active') throw new ApiError(403, 'This account is unavailable.');

  request.user = user;
  request.authSessionId = claims.sid;
  next();
}

module.exports = authMiddleware;
