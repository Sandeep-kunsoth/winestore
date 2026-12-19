const { createHash, randomBytes, randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const ApiError = require('./apiError');

const ISSUER = 'winestore';
const ACCESS_SECONDS = 15 * 60;
const REFRESH_SECONDS = 7 * 24 * 60 * 60;
const UUID_PATTERN = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function assertTokenConfiguration() {
  const { JWT_ACCESS_SECRET, JWT_REFRESH_SECRET } = process.env;
  if (!JWT_ACCESS_SECRET || !JWT_REFRESH_SECRET ||
      Buffer.byteLength(JWT_ACCESS_SECRET) < 32 || Buffer.byteLength(JWT_REFRESH_SECRET) < 32 ||
      JWT_ACCESS_SECRET === JWT_REFRESH_SECRET) {
    throw new Error('Configure separate JWT access and refresh secrets of at least 32 bytes.');
  }
}

function tokenOptions(type) {
  const access = type === 'access';
  return {
    secret: access ? process.env.JWT_ACCESS_SECRET : process.env.JWT_REFRESH_SECRET,
    audience: access ? 'winestore-api' : 'winestore-refresh',
    expiresIn: access ? ACCESS_SECONDS : REFRESH_SECONDS,
  };
}

function digestToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function signToken(type, userId, sessionId, issuedAt) {
  const { secret, audience, expiresIn } = tokenOptions(type);
  return jwt.sign({ sid: sessionId, tokenUse: type, iat: issuedAt }, secret, {
    algorithm: 'HS256',
    audience,
    issuer: ISSUER,
    subject: String(userId),
    jwtid: randomUUID(),
    expiresIn,
  });
}

function issueSession(userId, sessionId = randomUUID()) {
  assertTokenConfiguration();
  const issuedAt = Math.floor(Date.now() / 1000);
  const accessToken = signToken('access', userId, sessionId, issuedAt);
  const refreshToken = signToken('refresh', userId, sessionId, issuedAt);
  return {
    accessToken,
    refreshToken,
    session: {
      id: sessionId,
      tokenHash: digestToken(refreshToken),
      expiresAt: new Date((issuedAt + REFRESH_SECONDS) * 1000),
    },
  };
}

function verifyToken(token, type) {
  const { secret, audience } = tokenOptions(type);
  let claims;
  try {
    claims = jwt.verify(token, secret, { algorithms: ['HS256'], audience, issuer: ISSUER });
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) throw error;
  }
  if (!claims || claims.tokenUse !== type || !Number.isInteger(claims.exp) ||
      typeof claims.sub !== 'string' || typeof claims.sid !== 'string' || typeof claims.jti !== 'string' ||
      !/^[a-f0-9]{24}$/.test(claims.sub) || !UUID_PATTERN.test(claims.sid) ||
      !UUID_PATTERN.test(claims.jti)) {
    throw new ApiError(401, 'The session token is invalid or expired.');
  }
  return claims;
}

function createActionToken(minutes) {
  const token = randomBytes(32).toString('hex');
  return {
    token,
    record: {
      hash: digestToken(token),
      expiresAt: new Date(Date.now() + minutes * 60_000),
    },
  };
}

module.exports = {
  ACCESS_SECONDS, REFRESH_SECONDS, assertTokenConfiguration, digestToken,
  issueSession, verifyToken, createActionToken,
};
