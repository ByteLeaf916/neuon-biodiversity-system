const { verifyAccessToken } = require('../services/tokenService');

function unauthorized(res) {
  return res.status(401).json({
    error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
  });
}

function createAuthenticateBearer({ User, Role, authConfig }) {
  return async function authenticateBearer(req, res, next) {
    const authorization = req.get('authorization');
    const match = typeof authorization === 'string'
      && authorization.match(/^Bearer ([^\s]+)$/i);
    if (!match) return unauthorized(res);

    let claims;
    try {
      claims = verifyAccessToken(match[1], authConfig);
    } catch {
      return unauthorized(res);
    }

    if (typeof claims.sub !== 'string' || !/^[1-9]\d*$/.test(claims.sub)) {
      return unauthorized(res);
    }

    try {
      const user = await User.findByPk(claims.sub, {
        include: [{ model: Role, as: 'role', required: true }],
      });
      if (!user || !user.isActive) return unauthorized(res);

      req.authUser = {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: {
          key: user.role.key,
          name: user.role.name,
        },
      };
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { createAuthenticateBearer };
