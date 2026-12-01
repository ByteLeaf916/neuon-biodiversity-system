const { authenticateUser } = require('../services/authService');
const {
  refreshAccessToken, requestPasswordReset, resetPassword,
} = require('../services/authTokenService');

function unavailable(res) {
  return res.status(503).json({
    error: { code: 'AUTH_UNAVAILABLE', message: 'Authentication is unavailable' },
  });
}

function createAuthController({ User, Role, AuditLog, AuthToken, authConfig, mailService }) {
  return {
    login: async (req, res) => {
      if (!User || !Role) return unavailable(res);

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const result = await authenticateUser({
        User,
        Role,
        AuditLog,
        AuthToken,
        email: body.email,
        password: body.password,
        authConfig,
      });
      if (!result) {
        return res.status(401).json({
          error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' },
        });
      }

      return res.status(200).json(result);
    },
    refresh: async (req, res, next) => {
      if (!AuthToken) return unavailable(res);
      try {
        const result = await refreshAccessToken({
          AuthToken, User, Role, AuditLog,
          token: req.body?.refreshToken,
          authConfig,
        });
        if (!result) {
          return res.status(401).json({
            error: { code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token is invalid or expired' },
          });
        }
        return res.json(result);
      } catch (error) {
        return next(error);
      }
    },
    requestPasswordReset: async (req, res, next) => {
      if (!AuthToken || !mailService) {
        return res.status(503).json({
          error: { code: 'PASSWORD_RESET_UNAVAILABLE', message: 'Password reset is not configured' },
        });
      }
      try {
        await requestPasswordReset({
          User, AuthToken, AuditLog,
          email: req.body?.email,
          sendPasswordReset: mailService.sendPasswordReset,
        });
        return res.status(202).json({
          message: 'If the account exists, reset instructions will be sent.',
        });
      } catch (error) {
        return next(error);
      }
    },
    resetPassword: async (req, res, next) => {
      if (!AuthToken) return unavailable(res);
      try {
        const completed = await resetPassword({
          User, AuthToken, AuditLog,
          token: req.body?.token,
          password: req.body?.password,
        });
        if (!completed) {
          return res.status(400).json({
            error: { code: 'INVALID_RESET_TOKEN', message: 'Reset token is invalid or expired' },
          });
        }
        return res.status(204).end();
      } catch (error) {
        if (Number.isInteger(error.status) && typeof error.code === 'string') {
          return res.status(error.status).json({ error: { code: error.code, message: error.message } });
        }
        return next(error);
      }
    },
    currentUser: (req, res) => res.json({ user: req.authUser }),
  };
}

module.exports = { createAuthController };
