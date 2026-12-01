const { createInitialAdmin } = require('../src/services/adminBootstrapService');

describe('initial administrator bootstrap', () => {
  let sequelize;
  let User;
  let Role;
  let transaction;
  let adminRole;
  let AuditLog;

  beforeEach(() => {
    transaction = { LOCK: { UPDATE: 'UPDATE' } };
    adminRole = { id: 3 };
    sequelize = {
      transaction: jest.fn(async (callback) => callback(transaction)),
    };
    Role = { findOne: jest.fn().mockResolvedValue(adminRole) };
    User = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 4, email: 'admin@example.org' }),
    };
    AuditLog = { create: jest.fn().mockResolvedValue({}) };
  });

  test('creates one active admin with a bcrypt password hash in a transaction', async () => {
    const result = await createInitialAdmin({
      sequelize,
      User,
      Role,
      AuditLog,
      email: 'admin@example.org',
      displayName: 'System Administrator',
      password: 'a-long-synthetic-password',
    });

    expect(result.email).toBe('admin@example.org');
    expect(Role.findOne).toHaveBeenCalledWith({
      where: { key: 'administrator' },
      transaction,
      lock: 'UPDATE',
    });
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({
      email: 'admin@example.org',
      displayName: 'System Administrator',
      passwordHash: expect.stringMatching(/^\$2[aby]\$12\$/),
      roleId: adminRole.id,
      isActive: true,
    }), { transaction });
    expect(AuditLog.create).toHaveBeenCalledWith({
      action: 'admin.bootstrap.created',
      actorUserId: null,
      targetUserId: 4,
      metadata: { roleKey: 'administrator' },
    }, { transaction });
  });

  test('refuses to create a second administrator', async () => {
    User.findOne.mockResolvedValue({ id: 1 });

    await expect(createInitialAdmin({
      sequelize,
      User,
      Role,
      AuditLog,
      email: 'second-admin@example.org',
      displayName: 'Second Administrator',
      password: 'a-long-synthetic-password',
    })).rejects.toThrow('An administrator already exists');
    expect(User.create).not.toHaveBeenCalled();
  });

  test('requires the administrator role to exist', async () => {
    Role.findOne.mockResolvedValue(null);

    await expect(createInitialAdmin({
      sequelize,
      User,
      Role,
      AuditLog,
      email: 'admin@example.org',
      displayName: 'System Administrator',
      password: 'a-long-synthetic-password',
    })).rejects.toThrow('apply database migrations first');
    expect(User.create).not.toHaveBeenCalled();
  });

  test('rejects weak and overlong passwords', async () => {
    await expect(createInitialAdmin({
      sequelize, User, Role, email: 'admin@example.org',
      displayName: 'Administrator', password: 'short',
    })).rejects.toThrow('at least 12 characters');
    await expect(createInitialAdmin({
      sequelize, User, Role, email: 'admin@example.org',
      displayName: 'Administrator', password: 'a'.repeat(73),
    })).rejects.toThrow('72 UTF-8 bytes');
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });
});
