const jwt = require('jsonwebtoken');

const TOKEN_LIFETIME = '15m';

function createAccessToken(user, config) {
  if (Buffer.byteLength(config.jwtSecret || '', 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes');
  }

  return jwt.sign({}, config.jwtSecret, {
    algorithm: 'HS256',
    subject: String(user.id),
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
    expiresIn: TOKEN_LIFETIME,
  });
}

function verifyAccessToken(token, config) {
  return jwt.verify(token, config.jwtSecret, {
    algorithms: ['HS256'],
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  });
}

module.exports = { createAccessToken, verifyAccessToken };
