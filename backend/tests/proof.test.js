const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  publishAndCheck, fixture, ensureProofJwtSecret, ensureProofEncryptionKey, ensureProofHardwareContract,
} = require('../scripts/iotProof');
const { provisionDevice } = require('../scripts/provisionDevice');
const { validateTelemetry } = require('../src/validators/telemetry');

test('proof requires the exact database row, not only broker acknowledgement', async () => {
  const payload = fixture();
  const row = validateTelemetry({ deviceId: 'proof-device-001', payload });
  const publisher = { publishAsync: jest.fn().mockResolvedValue() };
  const models = { TelemetryReading: { findOne: jest.fn().mockResolvedValue(row) } };
  await expect(publishAndCheck(publisher, models, 'proof-device-001', payload)).resolves.toEqual(row);
  expect(publisher.publishAsync).toHaveBeenCalledWith('niah/devices/proof-device-001/telemetry', JSON.stringify(payload), { qos: 1, retain: false });
  models.TelemetryReading.findOne.mockResolvedValue({ ...row, temperatureC: 30 });
  await expect(publishAndCheck(publisher, models, 'proof-device-001', payload)).rejects.toThrow('does not match');
});

test('proof times out even when a database query never settles', async () => {
  jest.useFakeTimers();
  try {
    const models = { TelemetryReading: { findOne: jest.fn(() => new Promise(() => {})) } };
    const pending = publishAndCheck({ publishAsync: jest.fn().mockResolvedValue() }, models, 'proof-device-001', fixture());
    const assertion = expect(pending).rejects.toThrow('ten seconds');
    await jest.advanceTimersByTimeAsync(10000);
    await assertion;
  } finally { jest.useRealTimers(); }
});

test('device provisioning rejects production and invalid IDs before connecting', async () => {
  await expect(provisionDevice({ nodeEnv: 'production' }, 'device')).rejects.toThrow('development-only');
  await expect(provisionDevice({ nodeEnv: 'development', database: { enabled: true } }, 'bad/id')).rejects.toThrow('valid device ID');
});

test('upgrades an existing proof environment with a generated JWT secret exactly once', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'neuon-proof-'));
  const file = path.join(directory, 'backend.env');
  try {
    fs.writeFileSync(file, 'NODE_ENV=development\n');
    expect(ensureProofJwtSecret(file, () => 'a'.repeat(64))).toBe(true);
    expect(ensureProofJwtSecret(file, () => 'b'.repeat(64))).toBe(false);
    expect(fs.readFileSync(file, 'utf8').match(/^JWT_SECRET=/gm)).toHaveLength(1);
    expect(fs.readFileSync(file, 'utf8')).toContain(`JWT_SECRET=${'a'.repeat(64)}`);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('upgrades an existing proof environment with a valid encryption key exactly once', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'neuon-proof-'));
  const file = path.join(directory, 'backend.env');
  const encryptionKey = Buffer.alloc(32, 3).toString('base64url');
  try {
    fs.writeFileSync(file, 'NODE_ENV=development\n');
    expect(ensureProofEncryptionKey(file, () => encryptionKey)).toBe(true);
    expect(ensureProofEncryptionKey(file, () => Buffer.alloc(32, 4).toString('base64url'))).toBe(false);
    expect(fs.readFileSync(file, 'utf8').match(/^ENCRYPTION_KEY=/gm)).toHaveLength(1);
    expect(fs.readFileSync(file, 'utf8')).toContain(`ENCRYPTION_KEY=${encryptionKey}`);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('upgrades proof subscription and ACLs without changing credentials', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'neuon-proof-'));
  const backendFile = path.join(directory, 'backend.env');
  const aclFile = path.join(directory, 'acl');
  try {
    fs.writeFileSync(backendFile, 'MQTT_PASSWORD=preserve-me\nMQTT_TOPIC=devices/+/telemetry\n');
    fs.writeFileSync(aclFile, 'topic read devices/+/telemetry\ntopic write devices/node-001/telemetry\n');
    expect(ensureProofHardwareContract(backendFile, aclFile)).toBe(true);
    expect(fs.readFileSync(backendFile, 'utf8')).toContain('MQTT_PASSWORD=preserve-me');
    expect(fs.readFileSync(backendFile, 'utf8')).toContain('MQTT_TOPIC=niah/devices/+/telemetry');
    expect(fs.readFileSync(aclFile, 'utf8')).toContain('topic read niah/devices/+/telemetry');
    expect(ensureProofHardwareContract(backendFile, aclFile)).toBe(false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
