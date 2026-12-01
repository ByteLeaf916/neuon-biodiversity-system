const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');
const { hashPassword } = require('../src/services/passwordService');

const authConfig = {
  jwtSecret: 'synthetic-test-secret-that-is-at-least-32-bytes',
  jwtIssuer: 'test-issuer',
  jwtAudience: 'test-audience',
};

describe('authentication endpoints', () => {
  let Role;
  let User;
  let AuditLog;
  let AuthToken;
  let mailService;
  let activeUser;
  let passwordHash;

  beforeAll(async () => {
    passwordHash = await hashPassword('synthetic-admin-password');
  });

  beforeEach(() => {
    Role = {};
    activeUser = {
      id: 12,
      email: 'admin@example.org',
      displayName: 'System Administrator',
      passwordHash,
      isActive: true,
      role: { key: 'administrator', name: 'Administrator' },
      save: jest.fn(async () => {}),
    };
    User = {
      findOne: jest.fn(async ({ where }) => (
        where.email === activeUser.email ? activeUser : null
      )),
      findByPk: jest.fn(async (id) => (
        String(id) === String(activeUser.id) ? activeUser : null
      )),
    };
    AuditLog = { create: jest.fn().mockResolvedValue({}) };
    const transaction = { LOCK: { UPDATE: 'UPDATE' }, commit: jest.fn(), rollback: jest.fn() };
    AuthToken = {
      create: jest.fn(async (data) => ({ id: 1, ...data })),
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue([1]),
      sequelize: {
        transaction: jest.fn(async (callback) => (
          typeof callback === 'function' ? callback(transaction) : transaction
        )),
      },
    };
    mailService = { sendPasswordReset: jest.fn().mockResolvedValue(undefined) };
  });

  function app(options = {}) {
    return createApp(readEnv({ NODE_ENV: 'test' }), {
      User, Role, AuditLog, AuthToken, authConfig, ...options,
    });
  }

  test('logs in with valid credentials and issues a short-lived constrained JWT', async () => {
    const response = await request(app())
      .post('/api/login')
      .send({ email: ' ADMIN@example.org ', password: 'synthetic-admin-password' })
      .expect(200);

    expect(response.body.user).toEqual({
      id: 12,
      email: 'admin@example.org',
      displayName: 'System Administrator',
      role: { key: 'administrator', name: 'Administrator' },
    });
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.body.refreshToken).toEqual(expect.any(String));
    const claims = jwt.verify(response.body.accessToken, authConfig.jwtSecret, {
      algorithms: ['HS256'],
      issuer: authConfig.jwtIssuer,
      audience: authConfig.jwtAudience,
    });
    expect(claims.sub).toBe('12');
    expect(claims.exp - claims.iat).toBe(15 * 60);
    expect(User.findOne).toHaveBeenCalledWith({
      where: { email: 'admin@example.org' },
      include: [{ model: Role, as: 'role', required: true }],
    });
    expect(AuditLog.create).toHaveBeenCalledWith({
      action: 'auth.login.succeeded',
      actorUserId: activeUser.id,
      targetUserId: activeUser.id,
      metadata: null,
    }, expect.objectContaining({ transaction: expect.any(Object) }));
    expect(JSON.stringify(AuditLog.create.mock.calls)).not.toContain('synthetic-admin-password');
    expect(AuthToken.create).toHaveBeenCalledWith(expect.objectContaining({
      userId: activeUser.id,
      purpose: 'refresh',
      tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    }), expect.objectContaining({ transaction: expect.any(Object) }));
    expect(AuthToken.create.mock.calls[0][0].tokenHash).not.toBe(response.body.refreshToken);
  });

  test('rejects legacy visitor accounts even when their password is valid', async () => {
    activeUser.role = { key: 'visitor_park_guide', name: 'Visitor/Park Guide' };
    const response = await request(app())
      .post('/api/login')
      .send({ email: activeUser.email, password: 'synthetic-admin-password' })
      .expect(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test.each([
    ['unknown account', async () => { User.findOne.mockResolvedValue(null); }],
    ['incorrect password', async () => {}],
    ['disabled account', async () => { activeUser.isActive = false; }],
  ])('rejects %s with a generic credential error', async (_case, prepare) => {
    await prepare();
    const response = await request(app())
      .post('/api/login')
      .send({ email: 'admin@example.org', password: 'wrong-password' })
      .expect(401);
    expect(response.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' },
    });
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'auth.login.failed',
      metadata: { reason: 'invalid_credentials' },
    }), undefined);
    expect(JSON.stringify(AuditLog.create.mock.calls)).not.toContain('wrong-password');
  });

  test('does not expose login when database-backed user models are unavailable', async () => {
    const response = await request(createApp(readEnv({ NODE_ENV: 'test' })))
      .post('/api/login')
      .send({ email: 'admin@example.org', password: 'any-password' })
      .expect(503);
    expect(response.body.error.code).toBe('AUTH_UNAVAILABLE');
  });

  test('returns the current account and current database role for a valid bearer token', async () => {
    const token = jwt.sign({ sub: '12' }, authConfig.jwtSecret, {
      algorithm: 'HS256',
      issuer: authConfig.jwtIssuer,
      audience: authConfig.jwtAudience,
      expiresIn: '15m',
    });

    const response = await request(app())
      .get('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.user).toEqual({
      id: 12,
      email: 'admin@example.org',
      displayName: 'System Administrator',
      role: { key: 'administrator', name: 'Administrator' },
    });
    expect(User.findByPk).toHaveBeenCalledWith('12', {
      include: [{ model: Role, as: 'role', required: true }],
    });
  });

  test.each([
    ['missing token', undefined],
    ['malformed token', 'not-a-jwt'],
    ['wrong signature', jwt.sign({ sub: '12' }, 'wrong-secret-that-is-also-long-enough', {
      algorithm: 'HS256', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience,
    })],
    ['wrong algorithm', jwt.sign({ sub: '12' }, authConfig.jwtSecret, {
      algorithm: 'HS384', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience,
    })],
    ['wrong issuer', jwt.sign({ sub: '12' }, authConfig.jwtSecret, {
      algorithm: 'HS256', issuer: 'wrong-issuer', audience: authConfig.jwtAudience,
    })],
    ['wrong audience', jwt.sign({ sub: '12' }, authConfig.jwtSecret, {
      algorithm: 'HS256', issuer: authConfig.jwtIssuer, audience: 'wrong-audience',
    })],
    ['expired token', jwt.sign({ sub: '12' }, authConfig.jwtSecret, {
      algorithm: 'HS256', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience,
      expiresIn: -1,
    })],
  ])('rejects %s on protected identity endpoint', async (_case, token) => {
    const testRequest = request(app()).get('/api/me');
    if (token) testRequest.set('Authorization', `Bearer ${token}`);

    const response = await testRequest.expect(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  test('rejects an account disabled after its token was issued', async () => {
    const token = jwt.sign({ sub: '12' }, authConfig.jwtSecret, {
      algorithm: 'HS256',
      issuer: authConfig.jwtIssuer,
      audience: authConfig.jwtAudience,
    });
    activeUser.isActive = false;

    await request(app())
      .get('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  test('applies a dedicated five-attempt login rate limit', async () => {
    User.findOne.mockResolvedValue(null);
    const loginApp = app();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(loginApp)
        .post('/api/login')
        .send({ email: 'missing@example.org', password: 'wrong-password' })
        .expect(401);
    }

    const response = await request(loginApp)
      .post('/api/login')
      .send({ email: 'missing@example.org', password: 'wrong-password' })
      .expect(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
  });

  test('does not count successful logins toward the failed-attempt limit', async () => {
    const loginApp = app();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await request(loginApp)
        .post('/api/login')
        .send({ email: 'admin@example.org', password: 'synthetic-admin-password' })
        .expect(200);
    }

    await request(loginApp)
      .post('/api/login')
      .send({ email: 'admin@example.org', password: 'wrong-password' })
      .expect(401);
  });

  test('rotates a one-time refresh token and records the refresh event', async () => {
    const stored = {
      userId: activeUser.id,
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      save: jest.fn(async () => {}),
    };
    AuthToken.findOne.mockResolvedValue(stored);
    const response = await request(app())
      .post('/api/token/refresh')
      .send({ refreshToken: 'synthetic-refresh-token' })
      .expect(200);

    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.refreshToken).toEqual(expect.any(String));
    expect(stored.save).toHaveBeenCalled();
    expect(stored.consumedAt).toBeInstanceOf(Date);
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'auth.token_refresh.succeeded',
      actorUserId: activeUser.id,
    }), expect.objectContaining({ transaction: expect.any(Object) }));
  });

  test('refresh-token reuse revokes all remaining refresh tokens', async () => {
    AuthToken.findOne.mockResolvedValue({
      userId: activeUser.id,
      consumedAt: new Date(Date.now() - 1000),
    });

    await request(app())
      .post('/api/token/refresh')
      .send({ refreshToken: 'synthetic-replayed-token' })
      .expect(401);

    expect(AuthToken.update).toHaveBeenCalledWith(
      { consumedAt: expect.any(Date) },
      expect.objectContaining({
        where: expect.objectContaining({
          userId: activeUser.id,
          purpose: 'refresh',
          consumedAt: null,
        }),
        transaction: expect.any(Object),
      }),
    );
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'auth.token_refresh.reuse_detected',
      targetUserId: activeUser.id,
    }), expect.objectContaining({ transaction: expect.any(Object) }));
  });

  test('password-reset request sends a one-time link without returning the token or revealing account existence', async () => {
    User.findOne.mockImplementation(async ({ where }) => (
      where.email === activeUser.email ? activeUser : null
    ));
    const resetApp = app({ mailService });

    const found = await request(resetApp)
      .post('/api/password-reset/request')
      .send({ email: 'admin@example.org' })
      .expect(202);
    const missing = await request(resetApp)
      .post('/api/password-reset/request')
      .send({ email: 'missing@example.org' })
      .expect(202);
    expect(found.body).toEqual(missing.body);
    expect(found.body).not.toHaveProperty('token');
    expect(mailService.sendPasswordReset).toHaveBeenCalledTimes(1);
    const deliveredToken = mailService.sendPasswordReset.mock.calls[0][0].token;
    expect(AuthToken.create).toHaveBeenCalledWith(expect.objectContaining({
      purpose: 'password_reset',
      tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    }), { transaction: expect.any(Object) });
    expect(AuthToken.create.mock.calls[0][0].tokenHash).not.toBe(deliveredToken);
  });

  test('password reset consumes the token and invalidates outstanding refresh tokens', async () => {
    const resetToken = 'synthetic-one-time-reset-token';
    const stored = {
      userId: activeUser.id,
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      save: jest.fn(async () => {}),
    };
    AuthToken.findOne.mockResolvedValue(stored);

    await request(app())
      .post('/api/password-reset/confirm')
      .send({ token: resetToken, password: 'a-new-synthetic-password' })
      .expect(204);

    expect(activeUser.save).toHaveBeenCalledWith({ transaction: expect.any(Object) });
    expect(activeUser.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(stored.consumedAt).toBeInstanceOf(Date);
    expect(AuthToken.update).toHaveBeenCalledWith(
      { consumedAt: expect.any(Date) },
      expect.objectContaining({ where: expect.objectContaining({ purpose: 'refresh' }) }),
    );
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'auth.password_reset.completed',
      actorUserId: activeUser.id,
    }), expect.objectContaining({ transaction: expect.any(Object) }));
  });

  test('fails closed when password-reset delivery is not configured', async () => {
    await request(app())
      .post('/api/password-reset/request')
      .send({ email: 'admin@example.org' })
      .expect(503);
    expect(AuthToken.create).not.toHaveBeenCalled();
  });

  test('counts successful password-reset requests toward the rate limit', async () => {
    User.findOne.mockResolvedValue(null);
    const resetApp = app({ mailService });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(resetApp)
        .post('/api/password-reset/request')
        .send({ email: 'missing@example.org' })
        .expect(202);
    }

    await request(resetApp)
      .post('/api/password-reset/request')
      .send({ email: 'missing@example.org' })
      .expect(429);
    expect(mailService.sendPasswordReset).not.toHaveBeenCalled();
  });
});
