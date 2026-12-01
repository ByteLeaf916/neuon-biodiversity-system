const { UniqueConstraintError } = require('sequelize');
const { validateTelemetry } = require('../validators/telemetry');

const v1ReplayFields = ['schemaVersion', 'observedAt', 'temperatureC', 'relativeHumidityPct'];
const v2ReplayFields = [
  'schemaVersion', 'sequenceNumber', 'event', 'uptimeSeconds', 'rssiDbm',
  'temperatureC', 'relativeHumidityPct', 'ldr1Raw', 'ldr2Raw', 'ldr3Raw',
  'ldr1Pct', 'ldr2Pct', 'ldr3Pct', 'ldr1State', 'ldr2State', 'ldr3State',
  'lightMaxRaw', 'imuOk', 'tiltDegrees', 'joltPeakMs2', 'soilRaw', 'soilPct',
  'raining', 'rainRaw', 'localAlert',
];

function sameValue(left, right, field) {
  if (field === 'observedAt') return new Date(left).getTime() === new Date(right).getTime();
  return left === right || (typeof right === 'number' && Number(left) === right);
}

function sameReading(row, reading) {
  const fields = reading.schemaVersion === 2 ? v2ReplayFields : v1ReplayFields;
  return fields.every((field) => sameValue(row[field], reading[field], field));
}

function createTelemetryService({ Device, TelemetryReading }, { logger = console, now = () => new Date() } = {}) {
  return async function ingestTelemetry(envelope) {
    const reading = validateTelemetry(envelope);
    if (!reading) {
      logger.warn('Telemetry rejected: invalid supported payload or device ID');
      return { status: 'rejected', code: 'INVALID_TELEMETRY' };
    }
    const device = await Device.findByPk(reading.deviceId);
    if (!device || !device.enabled) {
      logger.warn('Telemetry rejected: device is unknown or disabled');
      return { status: 'rejected', code: 'DEVICE_UNAVAILABLE' };
    }
    const where = { deviceId: reading.deviceId, messageId: reading.messageId };
    const resolveReplay = (row) => {
      if (sameReading(row, reading)) return { status: 'duplicate' };
      logger.warn('Telemetry rejected: message UUID conflicts with a stored reading');
      return { status: 'rejected', code: 'MESSAGE_CONFLICT' };
    };
    const existing = await TelemetryReading.findOne({ where });
    if (existing) return resolveReplay(existing);
    try {
      await TelemetryReading.create({ ...reading, receivedAt: now() });
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error;
      const winner = await TelemetryReading.findOne({ where });
      if (!winner) throw error;
      return resolveReplay(winner);
    }
    logger.info('Telemetry persisted to MySQL');
    return { status: 'persisted' };
  };
}

module.exports = { createTelemetryService, sameReading };
