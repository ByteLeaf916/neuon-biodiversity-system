const { EventEmitter } = require('node:events');
const { UniqueConstraintError } = require('sequelize');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { validateCameraAlert } = require('../src/validators/cameraAlert');
const { createCameraAlertService } = require('../src/services/cameraAlertService');
const { parseCameraAlert, attachTelemetrySubscriber } = require('../src/iot/telemetrySubscriber');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');

const payload = {
  schema_version: 1,
  message_id: '9f4b8f66-4f1d-4c4e-8f0c-0a6f2f6d9a11',
  device_id: 'node-001',
  event: 'person_detected',
  model: 'yolov8n',
  objects: { person: 1, tool: 0, animal: 0 },
  labels: ['person 0.91'],
  confidence: 0.91,
  node_event: null,
};
const envelope = { deviceId: 'node-001', payload };

describe('camera alert validator', () => {
  test('accepts the exact version-one contract and normalizes names', () => {
    expect(validateCameraAlert(envelope)).toEqual({
      deviceId: 'node-001', messageId: payload.message_id, schemaVersion: 1, event: 'person_detected',
      model: 'yolov8n', personCount: 1, toolCount: 0, animalCount: 0, confidence: 0.91,
      labels: ['person 0.91'], nodeEvent: null,
    });
    expect(validateCameraAlert({ deviceId: 'node-001', payload: { ...payload, node_event: 'jolt', event: 'tamper_confirmed' } }))
      .toEqual(expect.objectContaining({ nodeEvent: 'jolt', event: 'tamper_confirmed' }));
  });

  test.each([
    ['extra field (e.g. a local photo path)', { ...payload, photo: 'captures/x.jpg' }],
    ['missing field', Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'labels'))],
    ['wrong schema version', { ...payload, schema_version: 2 }],
    ['unknown event', { ...payload, event: 'explosion' }],
    ['topic/payload device mismatch', { ...payload, device_id: 'other-node' }],
    ['bad UUID', { ...payload, message_id: 'not-a-uuid' }],
    ['confidence above one', { ...payload, confidence: 1.5 }],
    ['non-integer count', { ...payload, objects: { person: 1.5, tool: 0, animal: 0 } }],
    ['extra object class', { ...payload, objects: { person: 1, tool: 0, animal: 0, car: 1 } }],
    ['unknown node event', { ...payload, node_event: 'rain_start' }],
    ['too many labels', { ...payload, labels: Array.from({ length: 21 }, () => 'person 0.9') }],
    ['non-string label', { ...payload, labels: [1] }],
    ['model with path characters', { ...payload, model: '../models/x' }],
  ])('rejects %s', (_name, bad) => {
    expect(validateCameraAlert({ deviceId: 'node-001', payload: bad })).toBeNull();
  });

  test('rejects invalid device IDs and non-object payloads', () => {
    expect(validateCameraAlert({ deviceId: 'bad/id', payload })).toBeNull();
    expect(validateCameraAlert({ deviceId: 'node-001', payload: [] })).toBeNull();
    expect(validateCameraAlert()).toBeNull();
  });
});

describe('camera alert ingestion service', () => {
  let models;
  let logger;
  const now = () => new Date('2026-11-14T10:00:00.000Z');

  beforeEach(() => {
    logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
    models = {
      Device: { findByPk: jest.fn().mockResolvedValue({ id: 'node-001', enabled: true }) },
      CameraAlert: { findOne: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}) },
    };
  });

  test('persists a valid alert from an enabled device with a server timestamp', async () => {
    const result = await createCameraAlertService(models, { logger, now })(envelope);
    expect(result).toEqual({ status: 'persisted' });
    expect(models.CameraAlert.create).toHaveBeenCalledWith(expect.objectContaining({
      deviceId: 'node-001', event: 'person_detected', personCount: 1, receivedAt: now(),
    }));
  });

  test('rejects invalid payloads, unknown and disabled devices without writing', async () => {
    const ingest = createCameraAlertService(models, { logger, now });
    expect(await ingest({ deviceId: 'node-001', payload: { ...payload, extra: 1 } }))
      .toEqual({ status: 'rejected', code: 'INVALID_CAMERA_ALERT' });
    models.Device.findByPk.mockResolvedValueOnce(null);
    expect(await ingest(envelope)).toEqual({ status: 'rejected', code: 'DEVICE_UNAVAILABLE' });
    models.Device.findByPk.mockResolvedValueOnce({ id: 'node-001', enabled: false });
    expect(await ingest(envelope)).toEqual({ status: 'rejected', code: 'DEVICE_UNAVAILABLE' });
    expect(models.CameraAlert.create).not.toHaveBeenCalled();
  });

  test('treats identical redelivery as a duplicate and a changed payload as a conflict', async () => {
    const stored = validateCameraAlert(envelope);
    models.CameraAlert.findOne.mockResolvedValue(stored);
    const ingest = createCameraAlertService(models, { logger, now });
    expect(await ingest(envelope)).toEqual({ status: 'duplicate' });
    expect(await ingest({ deviceId: 'node-001', payload: { ...payload, confidence: 0.5 } }))
      .toEqual({ status: 'rejected', code: 'MESSAGE_CONFLICT' });
    expect(models.CameraAlert.create).not.toHaveBeenCalled();
  });

  test('resolves a concurrent insert race through the unique index', async () => {
    models.CameraAlert.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(validateCameraAlert(envelope));
    models.CameraAlert.create.mockRejectedValue(new UniqueConstraintError({}));
    expect(await createCameraAlertService(models, { logger, now })(envelope)).toEqual({ status: 'duplicate' });
  });

  test('propagates unexpected database failures so ingestion is not reported as confirmed', async () => {
    models.CameraAlert.create.mockRejectedValue(new Error('database down'));
    await expect(createCameraAlertService(models, { logger, now })(envelope)).rejects.toThrow('database down');
  });
});

describe('camera topic routing', () => {
  test('parses only camera topics within the size limit', () => {
    const body = Buffer.from(JSON.stringify(payload));
    expect(parseCameraAlert('niah/devices/node-001/camera', body)).toEqual({ deviceId: 'node-001', payload });
    expect(parseCameraAlert('niah/devices/node-001/telemetry', body)).toBeNull();
    expect(parseCameraAlert('niah/devices/+/camera', body)).toBeNull();
    expect(parseCameraAlert('niah/devices/node-001/camera', Buffer.alloc(16 * 1024 + 1))).toBeNull();
    expect(parseCameraAlert('niah/devices/node-001/camera', Buffer.from('[]'))).toBeNull();
  });

  test('delivers camera messages to onCamera and telemetry to onTelemetry', async () => {
    const client = new EventEmitter();
    const onCamera = jest.fn().mockResolvedValue({});
    const onTelemetry = jest.fn().mockResolvedValue({});
    const logger = { warn: jest.fn(), error: jest.fn() };
    const detach = attachTelemetrySubscriber(client, { onCamera, onTelemetry, logger });
    client.emit('message', 'niah/devices/node-001/camera', Buffer.from(JSON.stringify(payload)));
    client.emit('message', 'niah/devices/node-001/telemetry', Buffer.from('{}'));
    client.emit('message', 'niah/devices/node-001/camera', Buffer.from('not json'));
    await detach();
    expect(onCamera).toHaveBeenCalledTimes(1);
    expect(onTelemetry).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith('MQTT camera message rejected: invalid topic, JSON object, or size');
  });

  test('without onCamera, camera topics are not delivered as telemetry-shaped data', async () => {
    const client = new EventEmitter();
    const onTelemetry = jest.fn().mockResolvedValue({});
    const logger = { warn: jest.fn(), error: jest.fn() };
    const detach = attachTelemetrySubscriber(client, { onTelemetry, logger });
    client.emit('message', 'niah/devices/node-001/camera', Buffer.from(JSON.stringify(payload)));
    await detach();
    expect(onTelemetry).not.toHaveBeenCalled();
  });
});

describe('camera alert API', () => {
  const authConfig = {
    jwtSecret: 'synthetic-camera-api-secret-at-least-32-bytes', jwtIssuer: 'test-issuer', jwtAudience: 'test-audience',
  };
  const tokenFor = (user) => jwt.sign({ sub: String(user.id) }, authConfig.jwtSecret, {
    algorithm: 'HS256', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience,
  });
  const officer = { id: 1, email: 'o@example.org', displayName: 'O', isActive: true, role: { key: 'conservation_officer', name: 'Officer' } };
  const botanist = { id: 2, email: 'b@example.org', displayName: 'B', isActive: true, role: { key: 'botanist', name: 'Botanist' } };
  let CameraAlert;
  let app;

  beforeEach(() => {
    const users = new Map([['1', officer], ['2', botanist]]);
    CameraAlert = {
      findAll: jest.fn().mockResolvedValue([{
        id: 3, deviceId: 'node-001', messageId: payload.message_id, event: 'person_detected', model: 'yolov8n',
        personCount: 1, toolCount: 0, animalCount: 0, confidence: 0.91, labels: ['person 0.91'], nodeEvent: null,
        receivedAt: new Date('2026-11-14T10:00:00Z'), internalSecret: 'must-not-leak',
      }]),
    };
    app = createApp(readEnv({ NODE_ENV: 'test' }), {
      User: { findByPk: jest.fn(async (id) => users.get(String(id)) || null) },
      Role: {}, AuditLog: { create: jest.fn().mockResolvedValue({}) }, CameraAlert, authConfig,
    });
  });

  test('returns bounded newest-first alerts to authorized roles without extra fields', async () => {
    const response = await request(app).get('/api/camera-alerts?limit=5&deviceId=node-001')
      .set('Authorization', `Bearer ${tokenFor(officer)}`).expect(200);
    expect(CameraAlert.findAll).toHaveBeenCalledWith({
      where: { deviceId: 'node-001' }, order: [['receivedAt', 'DESC'], ['id', 'DESC']], limit: 5,
    });
    expect(response.body.data[0]).toEqual(expect.objectContaining({ deviceId: 'node-001', event: 'person_detected', personCount: 1 }));
    expect(response.body.data[0]).not.toHaveProperty('internalSecret');
  });

  test('requires authentication, an authorized role, and a valid query', async () => {
    await request(app).get('/api/camera-alerts').expect(401);
    await request(app).get('/api/camera-alerts').set('Authorization', `Bearer ${tokenFor(botanist)}`).expect(403);
    await request(app).get('/api/camera-alerts?limit=101').set('Authorization', `Bearer ${tokenFor(officer)}`).expect(400);
    await request(app).get('/api/camera-alerts?deviceId=bad/id').set('Authorization', `Bearer ${tokenFor(officer)}`).expect(400);
  });
});

describe('camera alert migration', () => {
  test('creates the table with a restricted device key, unique message index, and time index', async () => {
    const { DataTypes } = require('sequelize');
    const migration = require('../src/migrations/20261114000100-create-camera-alerts');
    const queryInterface = { createTable: jest.fn().mockResolvedValue(), addIndex: jest.fn().mockResolvedValue(), dropTable: jest.fn() };
    await migration.up(queryInterface, DataTypes);
    const [name, columns, options] = queryInterface.createTable.mock.calls[0];
    expect(name).toBe('camera_alerts');
    expect(columns.device_id).toEqual(expect.objectContaining({ allowNull: false, onDelete: 'RESTRICT' }));
    expect(columns).not.toHaveProperty('photo');
    expect(options.uniqueKeys.camera_alert_device_message_unique.fields).toEqual(['device_id', 'message_id']);
    expect(queryInterface.addIndex).toHaveBeenCalledWith('camera_alerts', ['received_at'], expect.any(Object));
    await migration.down(queryInterface);
    expect(queryInterface.dropTable).toHaveBeenCalledWith('camera_alerts');
  });
});
