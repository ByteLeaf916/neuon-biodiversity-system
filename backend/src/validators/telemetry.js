const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const deviceIdPattern = /^[A-Za-z0-9-]{1,64}$/;
const v1Fields = ['schemaVersion', 'messageId', 'observedAt', 'temperatureC', 'relativeHumidityPct'];
const v2Fields = [
  'schema_version', 'message_id', 'device_id', 'seq', 'event', 'uptime_s', 'rssi',
  'temp_c', 'humidity', 'ldr1', 'ldr2', 'ldr3', 'ldr1_pct', 'ldr2_pct', 'ldr3_pct',
  'ldr1_state', 'ldr2_state', 'ldr3_state', 'light_max', 'imu_ok', 'tilt_deg',
  'jolt_peak', 'soil_raw', 'soil_pct', 'raining', 'local_alert',
];
const events = new Set([
  'periodic', 'light_covered', 'light_bright', 'light_at_night', 'light_clear',
  'rain_start', 'rain_stop', 'jolt', 'tilt',
]);
const lightStates = new Set(['normal', 'covered', 'bright', 'night_light']);

function exactFields(payload, fields) {
  return Object.keys(payload).length === fields.length && fields.every((field) => Object.hasOwn(payload, field));
}

function finiteOrNull(value) {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function integerBetween(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function validateV1(deviceId, payload) {
  if (!exactFields(payload, v1Fields) || payload.schemaVersion !== 1
    || typeof payload.messageId !== 'string' || !uuid.test(payload.messageId)) return null;
  if (typeof payload.observedAt !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(payload.observedAt)) return null;
  const observedAt = new Date(payload.observedAt);
  if (!Number.isFinite(observedAt.getTime()) || observedAt.getUTCFullYear() < 1000) return null;
  const canonical = payload.observedAt.includes('.') ? payload.observedAt : payload.observedAt.replace('Z', '.000Z');
  if (observedAt.toISOString() !== canonical) return null;
  if (typeof payload.temperatureC !== 'number' || !Number.isFinite(payload.temperatureC)) return null;
  if (typeof payload.relativeHumidityPct !== 'number' || !Number.isFinite(payload.relativeHumidityPct)
    || payload.relativeHumidityPct < 0 || payload.relativeHumidityPct > 100) return null;
  return { deviceId, ...payload, messageId: payload.messageId.toLowerCase(), observedAt };
}

// Firmware with the analog rain input also reports the raw reading; it is optional so earlier payloads stay valid.
function validateV2(deviceId, payload) {
  const hasRainRaw = Object.hasOwn(payload, 'rain_raw');
  if (!exactFields(payload, hasRainRaw ? [...v2Fields, 'rain_raw'] : v2Fields) || payload.schema_version !== 2
    || typeof payload.message_id !== 'string' || !uuid.test(payload.message_id)
    || payload.device_id !== deviceId) return null;
  if (!integerBetween(payload.seq, 1, 4294967295)
    || !events.has(payload.event)
    || !integerBetween(payload.uptime_s, 0, 4294967295)
    || !integerBetween(payload.rssi, -127, 0)) return null;
  if (!finiteOrNull(payload.temp_c) || !finiteOrNull(payload.humidity)
    || (payload.humidity !== null && (payload.humidity < 0 || payload.humidity > 100))) return null;
  for (const field of ['ldr1', 'ldr2', 'ldr3', 'light_max', 'soil_raw']) {
    if (!integerBetween(payload[field], 0, 4095)) return null;
  }
  for (const field of ['ldr1_pct', 'ldr2_pct', 'ldr3_pct']) {
    if (!integerBetween(payload[field], 0, 1000)) return null;
  }
  for (const field of ['ldr1_state', 'ldr2_state', 'ldr3_state']) {
    if (!lightStates.has(payload[field])) return null;
  }
  if (typeof payload.imu_ok !== 'boolean' || !finiteOrNull(payload.tilt_deg)
    || !finiteOrNull(payload.jolt_peak)) return null;
  if ((!payload.imu_ok && (payload.tilt_deg !== null || payload.jolt_peak !== null))
    || (payload.imu_ok && (payload.tilt_deg === null || payload.jolt_peak === null
      || payload.tilt_deg < 0 || payload.tilt_deg > 180 || payload.jolt_peak < 0))) return null;
  if (hasRainRaw && !integerBetween(payload.rain_raw, 0, 4095)) return null;
  if (!integerBetween(payload.soil_pct, 0, 100)
    || typeof payload.raining !== 'boolean' || typeof payload.local_alert !== 'boolean') return null;

  return {
    deviceId,
    messageId: payload.message_id.toLowerCase(),
    schemaVersion: 2,
    observedAt: null,
    sequenceNumber: payload.seq,
    event: payload.event,
    uptimeSeconds: payload.uptime_s,
    rssiDbm: payload.rssi,
    temperatureC: payload.temp_c,
    relativeHumidityPct: payload.humidity,
    ldr1Raw: payload.ldr1,
    ldr2Raw: payload.ldr2,
    ldr3Raw: payload.ldr3,
    ldr1Pct: payload.ldr1_pct,
    ldr2Pct: payload.ldr2_pct,
    ldr3Pct: payload.ldr3_pct,
    ldr1State: payload.ldr1_state,
    ldr2State: payload.ldr2_state,
    ldr3State: payload.ldr3_state,
    lightMaxRaw: payload.light_max,
    imuOk: payload.imu_ok,
    tiltDegrees: payload.tilt_deg,
    joltPeakMs2: payload.jolt_peak,
    soilRaw: payload.soil_raw,
    soilPct: payload.soil_pct,
    raining: payload.raining,
    rainRaw: hasRainRaw ? payload.rain_raw : null,
    localAlert: payload.local_alert,
  };
}

function validateTelemetry({ deviceId, payload } = {}) {
  if (typeof deviceId !== 'string' || !deviceIdPattern.test(deviceId)
    || !payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (payload.schemaVersion === 1) return validateV1(deviceId, payload);
  if (payload.schema_version === 2) return validateV2(deviceId, payload);
  return null;
}

module.exports = { validateTelemetry };
