const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');

const authConfig = {
  jwtSecret: 'synthetic-telemetry-api-secret-at-least-32-bytes',
  jwtIssuer: 'test-issuer',
  jwtAudience: 'test-audience',
};

function tokenFor(user) {
  return jwt.sign({ sub: String(user.id) }, authConfig.jwtSecret, {
    algorithm: 'HS256', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience,
  });
}

describe('telemetry reading API', () => {
  const administrator = {
    id: 1, email: 'admin@example.org', displayName: 'Administrator', isActive: true,
    role: { key: 'administrator', name: 'Administrator' },
  };
  const botanist = {
    id: 2, email: 'botanist@example.org', displayName: 'Botanist', isActive: true,
    role: { key: 'botanist', name: 'Botanist' },
  };
  let users;
  let TelemetryReading;
  let app;

  beforeEach(() => {
    users = new Map([[String(administrator.id), administrator], [String(botanist.id), botanist]]);
    TelemetryReading = {
      findAll: jest.fn().mockResolvedValue([{
        id: 9,
        deviceId: 'proof-device-001',
        messageId: '6dd42cd1-b902-4096-87db-57e534816b98',
        schemaVersion: 2,
        sequenceNumber: 21,
        event: 'periodic',
        receivedAt: new Date('2026-11-01T15:06:28.883Z'),
        temperatureC: 25.8,
        relativeHumidityPct: 89,
        rssiDbm: -53,
        localAlert: false,
        internalSecret: 'must-not-leak',
      }]),
    };
    app = createApp(readEnv({ NODE_ENV: 'test' }), {
      User: { findByPk: jest.fn(async (id) => users.get(String(id)) || null) },
      Role: {},
      AuditLog: { create: jest.fn().mockResolvedValue({}) },
      TelemetryReading,
      authConfig,
    });
  });

  test('returns bounded newest-first readings to authorized roles', async () => {
    const response = await request(app)
      .get('/api/telemetry?limit=10&deviceId=proof-device-001')
      .set('Authorization', `Bearer ${tokenFor(administrator)}`)
      .expect(200);

    expect(TelemetryReading.findAll).toHaveBeenCalledWith({
      where: { deviceId: 'proof-device-001' },
      order: [['receivedAt', 'DESC'], ['id', 'DESC']],
      limit: 10,
    });
    expect(response.body.data[0]).toEqual(expect.objectContaining({
      deviceId: 'proof-device-001', temperatureC: 25.8, relativeHumidityPct: 89,
    }));
    expect(response.body.data[0]).not.toHaveProperty('internalSecret');
  });

  test('rejects missing authentication, unauthorized roles, and invalid queries', async () => {
    await request(app).get('/api/telemetry').expect(401);
    await request(app)
      .get('/api/telemetry')
      .set('Authorization', `Bearer ${tokenFor(botanist)}`)
      .expect(403);
    await request(app)
      .get('/api/telemetry?limit=101')
      .set('Authorization', `Bearer ${tokenFor(administrator)}`)
      .expect(400);
  });
});
