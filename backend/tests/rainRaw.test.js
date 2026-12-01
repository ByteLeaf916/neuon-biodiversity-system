const { validateTelemetry } = require('../src/validators/telemetry');
const { serializeReading } = require('../src/services/telemetryQueryService');

const base = {
  schema_version: 2, message_id: '550e8400-e29b-41d4-a716-446655440001', device_id: 'node-001', seq: 2,
  event: 'periodic', uptime_s: 3, rssi: -46, temp_c: 21.8, humidity: 58,
  ldr1: 2965, ldr2: 2416, ldr3: 1458, ldr1_pct: 100, ldr2_pct: 100, ldr3_pct: 100,
  ldr1_state: 'normal', ldr2_state: 'normal', ldr3_state: 'normal', light_max: 2965,
  imu_ok: true, tilt_deg: 0, jolt_peak: 0.8, soil_raw: 1084, soil_pct: 100, raining: true, local_alert: false,
};
const check = (payload) => validateTelemetry({ deviceId: 'node-001', payload });

test('accepts the analog-rain firmware payload with rain_raw and keeps the value', () => {
  expect(check({ ...base, rain_raw: 757 })).toEqual(expect.objectContaining({ rainRaw: 757, raining: true }));
});

test('payloads without rain_raw remain valid and store null', () => {
  expect(check(base)).toEqual(expect.objectContaining({ rainRaw: null }));
});

test.each([
  ['negative', -1], ['above ADC range', 4096], ['fractional', 12.5], ['string', '700'], ['null', null],
])('rejects a %s rain_raw', (_name, value) => {
  expect(check({ ...base, rain_raw: value })).toBeNull();
});

test('still rejects other unknown fields alongside rain_raw', () => {
  expect(check({ ...base, rain_raw: 700, sound_pp: 3 })).toBeNull();
});

test('migration adds a nullable column and the API exposes it', async () => {
  const { DataTypes } = require('sequelize');
  const migration = require('../src/migrations/20261114000200-add-rain-raw');
  const queryInterface = { addColumn: jest.fn().mockResolvedValue(), removeColumn: jest.fn().mockResolvedValue() };
  await migration.up(queryInterface, DataTypes);
  expect(queryInterface.addColumn).toHaveBeenCalledWith('telemetry_readings', 'rain_raw', expect.objectContaining({ allowNull: true }));
  await migration.down(queryInterface);
  expect(queryInterface.removeColumn).toHaveBeenCalledWith('telemetry_readings', 'rain_raw');
  expect(serializeReading({ id: 1, rainRaw: 757 })).toEqual(expect.objectContaining({ rainRaw: 757 }));
});
