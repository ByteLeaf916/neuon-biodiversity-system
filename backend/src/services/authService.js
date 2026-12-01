const { verifyPassword } = require('./passwordService');
const { createAccessToken } = require('./tokenService');
const { recordAuditEvent } = require('./auditLogService');
const { createRefreshToken } = require('./authTokenService');

const AUTHENTICATED_ROLE_KEYS = new Set(['botanist', 'conservation_officer', 'administrator']);

async function authenticateUser({ User, Role, AuditLog, AuthToken, email, password, authConfig }) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const validInput = normalizedEmail.length > 0 && normalizedEmail.length <= 254
    && typeof password === 'string' && password.length > 0
    && Buffer.byteLength(password, 'utf8') <= 72;
  const user = validInput ? await User.findOne({
    where: { email: normalizedEmail },
    include: [{ model: Role, as: 'role', required: true }],
  }) : null;
  const passwordMatches = Boolean(user && user.isActive && AUTHENTICATED_ROLE_KEYS.has(user.role.key))
    && await verifyPassword(password, user.passwordHash);

  if (!passwordMatches) {
    await recordAuditEvent({
      AuditLog,
      action: 'auth.login.failed',
      targetUserId: user?.id ?? null,
      metadata: { reason: 'invalid_credentials' },
    });
    return null;
  }

  const accessToken = createAccessToken(user, authConfig);
  let refreshToken;
  if (AuthToken) {
    await AuthToken.sequelize.transaction(async (transaction) => {
      refreshToken = await createRefreshToken({ AuthToken, userId: user.id, transaction });
      await recordAuditEvent({
        AuditLog,
        action: 'auth.login.succeeded',
        actorUserId: user.id,
        targetUserId: user.id,
        transaction,
      });
    });
  } else {
    await recordAuditEvent({
      AuditLog,
      action: 'auth.login.succeeded',
      actorUserId: user.id,
      targetUserId: user.id,
    });
  }
  return {
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: {
        key: user.role.key,
        name: user.role.name,
      },
    },
  };
}

module.exports = { authenticateUser };
