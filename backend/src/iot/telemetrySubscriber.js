// Envelope parsing only. This is NOT device authorization or sensor validation.
function parseTelemetry(topic, buffer) {
  const match = /^(?:niah\/)?devices\/([^/+#]+)\/telemetry$/.exec(topic);
  if (!match || buffer.length > 100 * 1024) return null;
  try {
    const payload = JSON.parse(buffer.toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return { deviceId: match[1], payload };
  } catch {
    return null;
  }
}

function parseCameraAlert(topic, buffer) {
  const match = /^(?:niah\/)?devices\/([^/+#]+)\/camera$/.exec(topic);
  if (!match || buffer.length > 16 * 1024) return null;
  try {
    const payload = JSON.parse(buffer.toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return { deviceId: match[1], payload };
  } catch {
    return null;
  }
}

function attachTelemetrySubscriber(client, { onTelemetry, onCamera, logger = console } = {}) {
  const pending = new Set();
  const handleCamera = async (topic, buffer) => {
    const envelope = parseCameraAlert(topic, buffer);
    if (!envelope) {
      logger.warn('MQTT camera message rejected: invalid topic, JSON object, or size');
      return;
    }
    try {
      await onCamera(envelope);
    } catch {
      logger.error('MQTT camera handler failed; ingestion was not confirmed');
    }
  };
  const handleMessage = async (topic, buffer) => {
    if (onCamera && /\/camera$/.test(topic)) return handleCamera(topic, buffer);
    const envelope = parseTelemetry(topic, buffer);
    if (!envelope) {
      logger.warn('MQTT message rejected: invalid topic, JSON object, or size');
      return;
    }
    if (!onTelemetry) {
      logger.warn('MQTT message discarded: ingestion service is not implemented');
      return;
    }
    try {
      await onTelemetry(envelope);
    } catch {
      logger.error('MQTT telemetry handler failed; ingestion was not confirmed');
    }
  };
  const onMessage = (topic, buffer) => {
    const operation = handleMessage(topic, buffer);
    pending.add(operation);
    void operation.then(() => pending.delete(operation), () => pending.delete(operation));
  };
  client.on('message', onMessage);
  return async () => {
    client.removeListener('message', onMessage);
    await Promise.allSettled([...pending]);
  };
}

module.exports = { parseTelemetry, parseCameraAlert, attachTelemetrySubscriber };
