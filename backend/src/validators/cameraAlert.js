const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const deviceIdPattern = /^[A-Za-z0-9-]{1,64}$/;
const modelPattern = /^[A-Za-z0-9._-]{1,64}$/;

const fields = [
  'schema_version', 'message_id', 'device_id', 'event', 'model', 'objects', 'labels', 'confidence', 'node_event',
];
const objectFields = ['person', 'tool', 'animal'];
const events = new Set([
  'person_detected', 'tool_detected', 'animal_detected', 'possible_poacher',
  'tamper_confirmed', 'node_event_animal', 'node_event_no_person',
]);
const nodeEvents = new Set(['jolt', 'tilt', 'light_covered', 'light_at_night']);

function exactFields(payload, expected) {
  return Object.keys(payload).length === expected.length && expected.every((field) => Object.hasOwn(payload, field));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Camera detection alert, schema version 1, published by the AI camera service on
// niah/devices/<id>/camera. Contains no image data and no file paths.
function validateCameraAlert({ deviceId, payload } = {}) {
  if (typeof deviceId !== 'string' || !deviceIdPattern.test(deviceId) || !isPlainObject(payload)) return null;
  if (!exactFields(payload, fields) || payload.schema_version !== 1) return null;
  if (typeof payload.message_id !== 'string' || !uuid.test(payload.message_id)) return null;
  if (payload.device_id !== deviceId || !events.has(payload.event)) return null;
  if (typeof payload.model !== 'string' || !modelPattern.test(payload.model)) return null;
  if (!isPlainObject(payload.objects) || !exactFields(payload.objects, objectFields)) return null;
  for (const field of objectFields) {
    const count = payload.objects[field];
    if (!Number.isInteger(count) || count < 0 || count > 1000) return null;
  }
  if (!Array.isArray(payload.labels) || payload.labels.length > 20
    || !payload.labels.every((label) => typeof label === 'string' && label.length >= 1 && label.length <= 64)) return null;
  if (typeof payload.confidence !== 'number' || !Number.isFinite(payload.confidence)
    || payload.confidence < 0 || payload.confidence > 1) return null;
  if (payload.node_event !== null && !nodeEvents.has(payload.node_event)) return null;

  return {
    deviceId,
    messageId: payload.message_id.toLowerCase(),
    schemaVersion: 1,
    event: payload.event,
    model: payload.model,
    personCount: payload.objects.person,
    toolCount: payload.objects.tool,
    animalCount: payload.objects.animal,
    confidence: payload.confidence,
    labels: payload.labels,
    nodeEvent: payload.node_event,
  };
}

module.exports = { validateCameraAlert, CAMERA_EVENTS: [...events] };
