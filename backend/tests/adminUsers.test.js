const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');
const { hashPassword } = require('../src/services/passwordService');

const authConfig = {
  jwtSecret: 'synthetic-admin-users-test-secret-over-32-bytes',
  jwtIssuer: 'test-issuer',
  jwtAudience: 'test-audience',
};

describe('administrator user management API', () => {
  let transaction;
  let sequelize;
  let Role;
  let User;
  let AuditLog;
  let administrator;
  let botanist;
  let passwordHash;
  let roleMap;

  beforeAll(async () => {
    passwordHash = await hashPassword('synthetic-admin-password');
  });

  beforeEach(() => {
    transaction = { LOCK: { UPDATE: 'UPDATE' } };
    sequelize = {
      transaction: jest.fn(async (callback) => callback(transaction)),
    };
    roleMap = {
      administrator: { id: 1, key: 'administrator', name: 'Administrator' },
      botanist: { id: 2, key: 'botanist', name: 'Botanist' },
      conservation_officer: { id: 3, key: 'conservation_officer', name: 'Conservation Officer' },
      visitor_park_guide: { id: 4, key: 'visitor_park_guide', name: 'Visitor/Park Guide' },
    };
    Role = {
      findOne: jest.fn(async ({ where }) => roleMap[where.key] || null),
    };
    administrator = {
      id: 10,
      email: 'admin@example.org',
      displayName: 'System Administrator',
      isActive: true,
      roleId: 1,
      role: roleMap.administrator,
      passwordHash,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      update: jest.fn(async (changes) => Object.assign(administrator, changes)),
    };
    botanist = {
      id: 11,
      email: 'botanist@example.org',
      displayName: 'Field Botanist',
      isActive: true,
      roleId: 2,
      role: roleMap.botanist,
      passwordHash,
      createdAt: new Date('2026-02-01T00:00:00Z'),
      update: jest.fn(async (changes) => {
        Object.assign(botanist, changes);
        botanist.role = Object.values(roleMap).find((role) => role.id === botanist.roleId);
      }),
    };
    User = {
      sequelize,
      findByPk: jest.fn(async (id) => {
        if (String(id) === '10') return administrator;
        if (String(id) === '11') return botanist;
        return null;
      }),
      findAll: jest.fn(async () => [administrator, botanist]),
      count: jest.fn(async () => 1),
      create: jest.fn(async (data) => ({ id: 12, createdAt: new Date(), ...data })),
    };
    AuditLog = { create: jest.fn().mockResolvedValue({}) };
  });

  function app() {
    return createApp(readEnv({ NODE_ENV: 'test' }), {
      sequelize, User, Role, AuditLog, authConfig,
    });
  }

  function tokenFor(sub, roleKey) {
    return jwt.sign({ sub: String(sub), role: roleKey }, authConfig.jwtSecret, {
      algorithm: 'HS256',
      issuer: authConfig.jwtIssuer,
      audience: authConfig.jwtAudience,
      expiresIn: '15m',
    });
  }

  test('requires authentication and administrator role for the account list', async () => {
    await request(app()).get('/api/admin/users').expect(401);
    await request(app())
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(11, 'botanist')}`)
      .expect(403);
    botanist.role = roleMap.conservation_officer;
    botanist.roleId = roleMap.conservation_officer.id;
    await request(app())
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(11, 'conservation_officer')}`)
      .expect(403);
    expect(AuditLog.create).toHaveBeenCalledWith({
      action: 'security.authorization.denied',
      actorUserId: botanist.id,
      targetUserId: null,
      metadata: { method: 'GET', route: '/api/admin/users/' },
    }, undefined);
  });

  test('lists real accounts without returning password hashes', async () => {
    const response = await request(app())
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(10, 'administrator')}`)
      .expect(200);

    expect(response.body.users).toHaveLength(2);
    expect(response.body.users[0]).toEqual(expect.objectContaining({
      id: 10,
      email: 'admin@example.org',
      displayName: 'System Administrator',
      isActive: true,
      role: { key: 'administrator', name: 'Administrator' },
    }));
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    expect(response.body.roles.map(({ key }) => key)).toEqual([
      'botanist', 'conservation_officer', 'administrator',
    ]);
    expect(User.findAll.mock.calls[0][0].attributes).not.toContain('passwordHash');
  });

  test('creates an account with a bcrypt hash and fixed role', async () => {
    const response = await request(app())
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(10, 'administrator')}`)
      .send({
        email: '  New.User@example.org ',
        displayName: 'New Field User',
        password: 'temporary-synthetic-password',
        roleKey: 'botanist',
      })
      .expect(201);

    expect(response.body.user).toEqual(expect.objectContaining({
      id: 12,
      email: 'new.user@example.org',
      displayName: 'New Field User',
      isActive: true,
      role: { key: 'botanist', name: 'Botanist' },
    }));
    const createArgs = User.create.mock.calls[0][0];
    expect(createArgs.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(createArgs.passwordHash).not.toBe('temporary-synthetic-password');
    expect(User.create.mock.calls[0][1]).toEqual({ transaction });
    expect(AuditLog.create).toHaveBeenCalledWith({
      action: 'admin.user.created',
      actorUserId: administrator.id,
      targetUserId: 12,
      metadata: { roleKey: 'botanist' },
    }, { transaction });
    expect(JSON.stringify(AuditLog.create.mock.calls)).not.toContain('temporary-synthetic-password');
  });

  test.each([
    ['invalid role', { email: 'new@example.org', displayName: 'New User', password: 'temporary-synthetic-password', roleKey: 'superuser' }, 400],
    ['short password', { email: 'new@example.org', displayName: 'New User', password: 'short', roleKey: 'botanist' }, 400],
    ['invalid email', { email: 'not-an-email', displayName: 'New User', password: 'temporary-synthetic-password', roleKey: 'botanist' }, 400],
  ])('rejects %s account input', async (_case, body, status) => {
    await request(app())
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(10, 'administrator')}`)
      .send(body)
      .expect(status);
    expect(User.create).not.toHaveBeenCalled();
  });

  test('updates a user role and active status', async () => {
    const response = await request(app())
      .patch('/api/admin/users/11')
      .set('Authorization', `Bearer ${tokenFor(10, 'administrator')}`)
      .send({ isActive: false })
      .expect(200);

    expect(botanist.update).toHaveBeenCalledWith({ isActive: false }, { transaction });
    expect(response.body.user.isActive).toBe(false);
    expect(AuditLog.create).toHaveBeenCalledWith({
      action: 'admin.user.updated',
      actorUserId: administrator.id,
      targetUserId: botanist.id,
      metadata: { isActive: { from: true, to: false } },
    }, { transaction });
    expect(User.findByPk).toHaveBeenCalledWith('11', expect.objectContaining({
      transaction,
      lock: 'UPDATE',
    }));
  });

  test('rejects assigning the removed visitor role', async () => {
    await request(app())
      .patch('/api/admin/users/11')
      .set('Authorization', `Bearer ${tokenFor(10, 'administrator')}`)
      .send({ roleKey: 'visitor_park_guide' })
      .expect(400);
    expect(botanist.update).not.toHaveBeenCalled();
  });

  test('does not allow an administrator to disable their own account', async () => {
    await request(app())
      .patch('/api/admin/users/10')
      .set('Authorization', `Bearer ${tokenFor(10, 'administrator')}`)
      .send({ isActive: false })
      .expect(409);
    expect(administrator.update).not.toHaveBeenCalled();
  });

  test('does not allow disabling or demoting the last active administrator', async () => {
    botanist.role = { id: 1, key: 'administrator', name: 'Administrator' };
    botanist.roleId = 1;
    await request(app())
      .patch('/api/admin/users/10')
      .set('Authorization', `Bearer ${tokenFor(11, 'administrator')}`)
      .send({ isActive: false })
      .expect(409);
    expect(administrator.update).not.toHaveBeenCalled();
  });
});
