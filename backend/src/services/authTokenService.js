'use strict';

const crypto = require('node:crypto');
const { Op } = require('sequelize');
const { createAccessToken } = require('./tokenService');
const { recordAuditEvent } = require('./auditLogService');
const { validatePassword } = require('./adminUserService');
const { hashPassword } = require('./passwordService');

const REFRESH_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_LIFETIME_MS = 30 * 60 * 1000;

function createOpaqueToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function hashOpaqueToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

async function storeToken({ AuthToken, userId, purpose, token, lifetimeMs, transaction }) {
  await AuthToken.create({
    userId,
    purpose,
    tokenHash: hashOpaqueToken(token),
    expiresAt: new Date(Date.now() + lifetimeMs),
    consumedAt: null,
  }, transaction ? { transaction } : undefined);
}

async function createRefreshToken({ AuthToken, userId, transaction }) {
  const token = createOpaqueToken();
  await storeToken({
    AuthToken, userId, purpose: 'refresh', token, lifetimeMs: REFRESH_LIFETIME_MS, transaction,
  });
  return token;
}

async function refreshAccessToken({ AuthToken, User, Role, AuditLog, token, authConfig }) {
  const invalid = () => null;
  if (typeof token !== 'string' || token.length > 128) return invalid();
  const tokenHash = hashOpaqueToken(token);
  return AuthToken.sequelize.transaction(async (transaction) => {
    const stored = await AuthToken.findOne({
      where: { tokenHash, purpose: 'refresh' },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!stored) {
      await recordAuditEvent({ AuditLog, action: 'auth.token_refresh.failed', transaction });
      return invalid();
    }
    if (stored.consumedAt) {
      await AuthToken.update(
        { consumedAt: new Date() },
        { where: { userId: stored.userId, purpose: 'refresh', consumedAt: null }, transaction },
      );
      await recordAuditEvent({
        AuditLog, action: 'auth.token_refresh.reuse_detected',
        targetUserId: stored.userId, transaction,
      });
      return invalid();
    }
    if (new Date(stored.expiresAt).getTime() <= Date.now()) {
      stored.consumedAt = new Date();
      await stored.save({ transaction });
      await recordAuditEvent({
        AuditLog, action: 'auth.token_refresh.failed',
        targetUserId: stored.userId, transaction,
      });
      return invalid();
    }

    const user = await User.findByPk(stored.userId, {
      include: [{ model: Role, as: 'role', required: true }],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!user || !user.isActive) {
      stored.consumedAt = new Date();
      await stored.save({ transaction });
      await recordAuditEvent({
        AuditLog, action: 'auth.token_refresh.failed', targetUserId: stored.userId, transaction,
      });
      return invalid();
    }

    stored.consumedAt = new Date();
    await stored.save({ transaction });
    const refreshToken = await createRefreshToken({
      AuthToken, userId: user.id, transaction,
    });
    await recordAuditEvent({
      AuditLog, action: 'auth.token_refresh.succeeded',
      actorUserId: user.id, targetUserId: user.id, transaction,
    });
    return { accessToken: createAccessToken(user, authConfig), refreshToken };
  });
}

async function requestPasswordReset({ User, AuthToken, AuditLog, email, sendPasswordReset }) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || normalizedEmail.length > 254) return;
  const user = await User.findOne({ where: { email: normalizedEmail } });
  if (!user || !user.isActive) return;

  const token = createOpaqueToken();
  const transaction = await AuthToken.sequelize.transaction();
  try {
    await storeToken({
      AuthToken, userId: user.id, purpose: 'password_reset',
      token, lifetimeMs: RESET_LIFETIME_MS, transaction,
    });
    await AuthToken.update(
      { consumedAt: new Date() },
      {
        where: {
          userId: user.id,
          purpose: 'password_reset',
          consumedAt: null,
          tokenHash: { [Op.ne]: hashOpaqueToken(token) },
        },
        transaction,
      },
    );
    await recordAuditEvent({
      AuditLog, action: 'auth.password_reset.requested',
      targetUserId: user.id, transaction,
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  try {
    await sendPasswordReset({ email: user.email, token });
  } catch (error) {
    await AuthToken.update(
      { consumedAt: new Date() },
      { where: { tokenHash: hashOpaqueToken(token), purpose: 'password_reset', consumedAt: null } },
    );
    throw error;
  }
}

async function resetPassword({ User, AuthToken, AuditLog, token, password }) {
  validatePassword(password);
  if (typeof token !== 'string' || token.length > 128) return false;
  const tokenHash = hashOpaqueToken(token);
  return AuthToken.sequelize.transaction(async (transaction) => {
    const stored = await AuthToken.findOne({
      where: { tokenHash, purpose: 'password_reset', consumedAt: null },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!stored || new Date(stored.expiresAt).getTime() <= Date.now()) return false;

    const user = await User.findByPk(stored.userId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!user || !user.isActive) return false;
    user.passwordHash = await hashPassword(password);
    await user.save({ transaction });
    stored.consumedAt = new Date();
    await stored.save({ transaction });
    await AuthToken.update(
      { consumedAt: new Date() },
      { where: { userId: user.id, purpose: 'refresh', consumedAt: null }, transaction },
    );
    await AuthToken.update(
      { consumedAt: new Date() },
      {
        where: {
          userId: user.id,
          purpose: 'password_reset',
          consumedAt: null,
        },
        transaction,
      },
    );
    await recordAuditEvent({
      AuditLog, action: 'auth.password_reset.completed',
      actorUserId: user.id, targetUserId: user.id, transaction,
    });
    return true;
  });
}

module.exports = {
  createOpaqueToken,
  hashOpaqueToken,
  createRefreshToken,
  refreshAccessToken,
  requestPasswordReset,
  resetPassword,
};
