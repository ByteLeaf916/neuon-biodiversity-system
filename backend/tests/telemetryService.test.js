const { UniqueConstraintError } = require('sequelize');
const { validateTelemetry } = require('../src/validators/telemetry');
const { createTelemetryService } = require('../src/services/telemetryService');

const payload = {
  schemaVersion: 1, messageId: '550e8400-e29b-41d4-a716-446655440000',
  observedAt: '2026-10-12T00:00:00.000Z', temperatureC: 25.5, relativeHumidityPct: 70,
};
const envelope = { deviceId: 'unit-test', payload };
const hardwarePayload = {
  schema_version: 2,
  message_id: '550e8400-e29b-41d4-a716-446655440001',
  device_id: 'unit-test',
  seq: 42,
  event: 'periodic',
  uptime_s: 3600,
  rssi: -58,
  temp_c: 28.4,
  humidity: 76,
  ldr1: 1262,
  ldr2: 1336,
  ldr3: 1860,
  ldr1_pct: 100,
  ldr2_pct: 99,
  ldr3_pct: 101,
  ldr1_state: 'normal',
  ldr2_state: 'normal',
  ldr3_state: 'normal',
  light_max: 1860,
  imu_ok: true,
  tilt_deg: 0.4,
  jolt_peak: 0.6,
  soil_raw: 3050,
  soil_pct: 50,
  raining: false,
  local_alert: false,
};
const hardwareEnvelope = { deviceId: 'unit-test', payload: hardwarePayload };
let models;
let logger;
let ingest;

beforeEach(() => {
  models = {
    Device: { findByPk: jest.fn().mockResolvedValue({ enabled: true }) },
    TelemetryReading: { findOne: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: '1' }) },
  };
  logger = { info: jest.fn(), warn: jest.fn() };
  ingest = createTelemetryService(models, { logger, now: () => new Date('2026-10-12T00:01:00Z') });
});

test('validates boundary humidity and canonical UTC dates without coercion', () => {
  expect(validateTelemetry(envelope)).toEqual({ deviceId: 'unit-test', ...payload, observedAt: new Date(payload.observedAt) });
  for (const humidity of [0, 100]) expect(validateTelemetry({ ...envelope, payload: { ...payload, relativeHumidityPct: humidity } })).not.toBeNull();
  expect(validateTelemetry({ ...envelope, payload: { ...payload, observedAt: '2026-10-12T00:00:00Z' } }).observedAt.toISOString()).toBe(payload.observedAt);
});

test.each([
  { unexpected: true }, { schemaVersion: 2 }, { messageId: 'not-a-uuid' },
  { observedAt: '2026-02-30T00:00:00Z' }, { observedAt: '2026-10-12T00:00:00+00:00' },
  { observedAt: '0001-01-01T00:00:00Z' }, { temperatureC: '25' }, { temperatureC: Infinity },
  { relativeHumidityPct: -1 }, { relativeHumidityPct: 101 }, { relativeHumidityPct: NaN },
])('rejects malformed fields before database access: %j', async (change) => {
  expect(await ingest({ ...envelope, payload: { ...payload, ...change } })).toEqual({ status: 'rejected', code: 'INVALID_TELEMETRY' });
  expect(models.Device.findByPk).not.toHaveBeenCalled();
});

test.each(['', 'a/b', 'a_b', 'x'.repeat(65)])('rejects invalid topic-derived device IDs: %s', async (deviceId) => {
  expect((await ingest({ ...envelope, deviceId })).code).toBe('INVALID_TELEMETRY');
});

test('rejects missing fields, arrays, and null payloads', () => {
  const missing = { ...payload };
  delete missing.temperatureC;
  for (const input of [missing, [], null]) expect(validateTelemetry({ deviceId: 'unit-test', payload: input })).toBeNull();
});

test.each([null, { enabled: false }])('unknown/disabled devices never insert', async (device) => {
  models.Device.findByPk.mockResolvedValue(device);
  expect((await ingest(envelope)).code).toBe('DEVICE_UNAVAILABLE');
  expect(models.TelemetryReading.create).not.toHaveBeenCalled();
});

test('logs persistence only after the write resolves', async () => {
  let resolve;
  models.TelemetryReading.create.mockReturnValue(new Promise((done) => { resolve = done; }));
  const pending = ingest(envelope);
  await new Promise(setImmediate);
  expect(logger.info).not.toHaveBeenCalled();
  resolve({ id: '1' });
  await expect(pending).resolves.toEqual({ status: 'persisted' });
  expect(models.TelemetryReading.create).toHaveBeenCalledWith(expect.objectContaining({ receivedAt: new Date('2026-10-12T00:01:00Z') }));
  expect(logger.info).toHaveBeenCalledWith('Telemetry persisted to MySQL');
});

test('identical UUID replay is a no-op; conflicting reuse is rejected', async () => {
  models.TelemetryReading.findOne.mockResolvedValue({ ...payload, observedAt: new Date(payload.observedAt) });
  await expect(ingest(envelope)).resolves.toEqual({ status: 'duplicate' });
  expect(models.TelemetryReading.create).not.toHaveBeenCalled();
  expect((await ingest({ ...envelope, payload: { ...payload, temperatureC: 26 } })).code).toBe('MESSAGE_CONFLICT');
  expect(logger.info).not.toHaveBeenCalled();
});

test('database uniqueness handles concurrent insert races', async () => {
  models.TelemetryReading.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...payload });
  models.TelemetryReading.create.mockRejectedValue(new UniqueConstraintError());
  await expect(ingest(envelope)).resolves.toEqual({ status: 'duplicate' });
  expect(logger.info).not.toHaveBeenCalled();
});

test('database write failure propagates without success logging', async () => {
  models.TelemetryReading.create.mockRejectedValue(new Error('sensitive database detail'));
  await expect(ingest(envelope)).rejects.toThrow();
  expect(logger.info).not.toHaveBeenCalled();
});

test('normalizes and persists the confirmed version-two hardware payload', async () => {
  const reading = validateTelemetry(hardwareEnvelope);
  expect(reading).toEqual(expect.objectContaining({
    schemaVersion: 2,
    messageId: hardwarePayload.message_id,
    observedAt: null,
    sequenceNumber: 42,
    event: 'periodic',
    temperatureC: 28.4,
    relativeHumidityPct: 76,
    soilPct: 50,
    raining: false,
  }));

  await expect(ingest(hardwareEnvelope)).resolves.toEqual({ status: 'persisted' });
  expect(models.TelemetryReading.create).toHaveBeenCalledWith(expect.objectContaining({
    ...reading,
    receivedAt: new Date('2026-10-12T00:01:00Z'),
  }));
});

test('accepts nullable failed hardware sensors and rejects a payload device mismatch', async () => {
  const failedSensors = {
    ...hardwarePayload,
    temp_c: null,
    humidity: null,
    imu_ok: false,
    tilt_deg: null,
    jolt_peak: null,
  };
  expect(validateTelemetry({ deviceId: 'unit-test', payload: failedSensors })).toEqual(expect.objectContaining({
    temperatureC: null,
    relativeHumidityPct: null,
    imuOk: false,
  }));
  expect(validateTelemetry({ deviceId: 'different-node', payload: hardwarePayload })).toBeNull();
});

test('version-two replay checks every normalized hardware field', async () => {
  const reading = validateTelemetry(hardwareEnvelope);
  models.TelemetryReading.findOne.mockResolvedValue(reading);
  await expect(ingest(hardwareEnvelope)).resolves.toEqual({ status: 'duplicate' });

  models.TelemetryReading.findOne.mockResolvedValue({ ...reading, soilPct: 51 });
  await expect(ingest(hardwareEnvelope)).resolves.toEqual({ status: 'rejected', code: 'MESSAGE_CONFLICT' });
});
