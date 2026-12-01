const { hashPassword } = require('./passwordService');
const { recordAuditEvent } = require('./auditLogService');

const MANAGEABLE_ROLE_KEYS = new Set(['botanist', 'conservation_officer', 'administrator']);

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_BYTES = 72;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function serviceError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function normalizeAccountInput(input) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  const roleKey = typeof input.roleKey === 'string' ? input.roleKey : '';

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw serviceError(400, 'INVALID_EMAIL', 'Enter a valid email address');
  }
  if (!displayName || displayName.length > 120) {
    throw serviceError(400, 'INVALID_DISPLAY_NAME', 'Display name must be between 1 and 120 characters');
  }
  if (!MANAGEABLE_ROLE_KEYS.has(roleKey)) {
    throw serviceError(400, 'INVALID_ROLE', 'Select Botanist, Conservation Officer, or Administrator');
  }

  return { email, displayName, roleKey };
}

function validatePassword(password) {
  if (typeof password !== 'string' || Array.from(password).length < MIN_PASSWORD_LENGTH) {
    throw serviceError(400, 'WEAK_PASSWORD', `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw serviceError(400, 'PASSWORD_TOO_LONG', `Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes`);
  }
}

async function listUsers({ User, Role }) {
  const users = await User.findAll({
    attributes: ['id', 'email', 'displayName', 'isActive', 'roleId', 'createdAt', 'updatedAt'],
    include: [{ model: Role, as: 'role', attributes: ['key', 'name'], required: true }],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
  });
  return users.map((user) => ({
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    isActive: user.isActive,
    createdAt: user.createdAt,
    role: { key: user.role.key, name: user.role.name },
  }));
}

async function createUser({ User, Role, AuditLog, actorUserId, input }) {
  const { email, displayName, roleKey } = normalizeAccountInput(input);
  validatePassword(input.password);

  try {
    return await User.sequelize.transaction(async (transaction) => {
      await Role.findOne({
        where: { key: 'administrator' },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const role = await Role.findOne({ where: { key: roleKey }, transaction });
      if (!role) {
        throw serviceError(400, 'INVALID_ROLE', 'Select one of the available roles');
      }

      const user = await User.create({
        email,
        displayName,
        passwordHash: await hashPassword(input.password),
        roleId: role.id,
        isActive: true,
      }, { transaction });
      await recordAuditEvent({
        AuditLog,
        action: 'admin.user.created',
        actorUserId,
        targetUserId: user.id,
        metadata: { roleKey: role.key },
        transaction,
      });
      return {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        isActive: user.isActive,
        createdAt: user.createdAt,
        role: { key: role.key, name: role.name },
      };
    });
  } catch (error) {
    if (Number.isInteger(error.status)) throw error;
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw serviceError(409, 'EMAIL_IN_USE', 'An account with this email already exists');
    }
    if (error.name === 'SequelizeValidationError') {
      throw serviceError(400, 'INVALID_ACCOUNT', 'Account details are invalid');
    }
    throw error;
  }
}

async function updateUser({ sequelize, User, Role, AuditLog, actorId, userId, input }) {
  const updates = {};
  let requestedRoleKey;
  if (Object.hasOwn(input, 'isActive')) {
    if (typeof input.isActive !== 'boolean') {
      throw serviceError(400, 'INVALID_STATUS', 'Account status must be active or inactive');
    }
    updates.isActive = input.isActive;
  }
  if (Object.hasOwn(input, 'roleKey')) {
    if (typeof input.roleKey !== 'string' || !MANAGEABLE_ROLE_KEYS.has(input.roleKey)) {
      throw serviceError(400, 'INVALID_ROLE', 'Select Botanist, Conservation Officer, or Administrator');
    }
    const role = await Role.findOne({ where: { key: input.roleKey } });
    if (!role) throw serviceError(400, 'INVALID_ROLE', 'Select one of the available roles');
    updates.roleId = role.id;
    requestedRoleKey = role.key;
  }
  if (Object.keys(updates).length === 0) {
    throw serviceError(400, 'EMPTY_UPDATE', 'Provide a role or account status to update');
  }

  return sequelize.transaction(async (transaction) => {
    const target = await User.findByPk(userId, {
      include: [{ model: Role, as: 'role', required: true }],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!target) throw serviceError(404, 'USER_NOT_FOUND', 'Account not found');

    const wasActiveAdmin = target.isActive && target.role.key === 'administrator';
    const becomesActiveAdmin = (updates.isActive ?? target.isActive)
      && (updates.roleId ?? target.roleId) === target.roleId
      && target.role.key === 'administrator';
    const adminRole = await Role.findOne({
      where: { key: 'administrator' },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!adminRole) {
      throw serviceError(500, 'ADMIN_ROLE_MISSING', 'Administrator role is missing');
    }

    if (wasActiveAdmin && !becomesActiveAdmin) {
      if (String(target.id) === String(actorId)) {
        throw serviceError(409, 'CANNOT_MODIFY_SELF', 'You cannot disable or demote your own account');
      }
      const activeAdminCount = await User.count({
        where: { roleId: adminRole.id, isActive: true },
        transaction,
      });
      if (activeAdminCount <= 1) {
        throw serviceError(409, 'LAST_ACTIVE_ADMIN', 'The last active administrator cannot be disabled or demoted');
      }
    }

    const changed = {};
    if (Object.hasOwn(updates, 'roleId') && updates.roleId !== target.roleId) {
      changed.role = { from: target.role.key, to: requestedRoleKey };
    }
    if (Object.hasOwn(updates, 'isActive') && updates.isActive !== target.isActive) {
      changed.isActive = { from: target.isActive, to: updates.isActive };
    }

    await target.update(updates, { transaction });
    if (Object.keys(changed).length > 0) {
      await recordAuditEvent({
        AuditLog,
        action: 'admin.user.updated',
        actorUserId: actorId,
        targetUserId: target.id,
        metadata: changed,
        transaction,
      });
    }
    const updated = await User.findByPk(userId, {
      include: [{ model: Role, as: 'role', attributes: ['key', 'name'], required: true }],
      attributes: ['id', 'email', 'displayName', 'isActive', 'createdAt', 'updatedAt'],
      transaction,
    });
    return {
      id: updated.id,
      email: updated.email,
      displayName: updated.displayName,
      isActive: updated.isActive,
      createdAt: updated.createdAt,
      role: { key: updated.role.key, name: updated.role.name },
    };
  });
}

module.exports = { listUsers, createUser, updateUser, validatePassword };
