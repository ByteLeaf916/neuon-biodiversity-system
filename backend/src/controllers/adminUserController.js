const { ROLE_DEFINITIONS } = require('../models');
const { listUsers, createUser, updateUser } = require('../services/adminUserService');

function handleServiceError(error, res, next) {
  if (Number.isInteger(error.status) && typeof error.code === 'string') {
    return res.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
  }
  return next(error);
}

function createAdminUserController({ sequelize, User, Role, AuditLog }) {
  return {
    list: async (_req, res, next) => {
      try {
        const users = await listUsers({ User, Role });
        return res.json({ users, roles: ROLE_DEFINITIONS.map(({ key, name }) => ({ key, name })) });
      } catch (error) {
        return next(error);
      }
    },
    create: async (req, res, next) => {
      try {
        const user = await createUser({
          User,
          Role,
          AuditLog,
          actorUserId: req.authUser.id,
          input: req.body || {},
        });
        return res.status(201).json({ user });
      } catch (error) {
        return handleServiceError(error, res, next);
      }
    },
    update: async (req, res, next) => {
      if (!/^[1-9]\d*$/.test(req.params.userId)) {
        return res.status(400).json({
          error: { code: 'INVALID_USER_ID', message: 'Account ID is invalid' },
        });
      }
      try {
        const user = await updateUser({
          sequelize,
          User,
          Role,
          AuditLog,
          actorId: req.authUser.id,
          userId: req.params.userId,
          input: req.body || {},
        });
        return res.json({ user });
      } catch (error) {
        return handleServiceError(error, res, next);
      }
    },
  };
}

module.exports = { createAdminUserController };
