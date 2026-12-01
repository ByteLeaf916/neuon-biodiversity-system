const { AppError } = require('../utils/appError');

const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

function parseTelemetryQuery(query = {}) {
  const limitText = query.limit === undefined ? '50' : String(query.limit);
  if (!/^[1-9]\d*$/.test(limitText)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'limit must be an integer between 1 and 100');
  }
  const limit = Number(limitText);
  if (limit > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'limit must be an integer between 1 and 100');
  }
  const deviceId = query.deviceId === undefined ? undefined : String(query.deviceId).trim();
  if (deviceId !== undefined && !DEVICE_ID_PATTERN.test(deviceId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'deviceId is invalid');
  }
  return { limit, deviceId };
}

function serializeReading(row) {
  const value = typeof row.get === 'function' ? row.get({ plain: true }) : row;
  return {
    id: value.id,
    deviceId: value.deviceId,
    messageId: value.messageId,
    schemaVersion: value.schemaVersion,
    sequenceNumber: value.sequenceNumber,
    event: value.event,
    receivedAt: value.receivedAt,
    observedAt: value.observedAt,
    rssiDbm: value.rssiDbm,
    temperatureC: value.temperatureC,
    relativeHumidityPct: value.relativeHumidityPct,
    ldr1Raw: value.ldr1Raw,
    ldr2Raw: value.ldr2Raw,
    ldr3Raw: value.ldr3Raw,
    ldr1Pct: value.ldr1Pct,
    ldr2Pct: value.ldr2Pct,
    ldr3Pct: value.ldr3Pct,
    soilRaw: value.soilRaw,
    soilPct: value.soilPct,
    raining: value.raining,
    rainRaw: value.rainRaw,
    imuOk: value.imuOk,
    tiltDegrees: value.tiltDegrees,
    joltPeakMs2: value.joltPeakMs2,
    localAlert: value.localAlert,
  };
}

async function listTelemetryReadings({ TelemetryReading }, query) {
  const { limit, deviceId } = parseTelemetryQuery(query);
  const rows = await TelemetryReading.findAll({
    where: deviceId ? { deviceId } : {},
    order: [['receivedAt', 'DESC'], ['id', 'DESC']],
    limit,
  });
  return rows.map(serializeReading);
}

module.exports = { listTelemetryReadings, parseTelemetryQuery, serializeReading };
