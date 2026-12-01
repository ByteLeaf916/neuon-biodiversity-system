const { hashPassword } = require('./passwordService');
const { recordAuditEvent } = require('./auditLogService');

const MIN_PASSWORD_LENGTH = 12;
const MAX_BCRYPT_PASSWORD_BYTES = 72;

async function createInitialAdmin({
  sequelize,
  User,
  Role,
  AuditLog,
  email,
  displayName,
  password,
}) {
  if (typeof password !== 'string' || Array.from(password).length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Initial administrator password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES) {
    throw new Error(`Password must not exceed ${MAX_BCRYPT_PASSWORD_BYTES} UTF-8 bytes`);
  }

  return sequelize.transaction(async (transaction) => {
    const adminRole = await Role.findOne({
      where: { key: 'administrator' },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!adminRole) {
      throw new Error('Administrator role is missing; apply database migrations first');
    }

    const existingAdmin = await User.findOne({
      where: { roleId: adminRole.id },
      transaction,
    });
    if (existingAdmin) {
      throw new Error('An administrator already exists; initial setup is only allowed once');
    }

    const passwordHash = await hashPassword(password);
    const user = await User.create({
      email,
      displayName,
      passwordHash,
      roleId: adminRole.id,
      isActive: true,
    }, { transaction });
    await recordAuditEvent({
      AuditLog,
      action: 'admin.bootstrap.created',
      targetUserId: user.id,
      metadata: { roleKey: 'administrator' },
      transaction,
    });
    return user;
  });
}

module.exports = { createInitialAdmin };
