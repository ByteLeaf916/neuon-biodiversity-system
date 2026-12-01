const mqtt = require('mqtt');
const fs = require('node:fs');
const { attachTelemetrySubscriber } = require('./telemetrySubscriber');

async function startMqtt(config, { logger = console, onTelemetry, onCamera } = {}) {
  const url = new URL(config.url);
  if (!['mqtt:', 'mqtts:'].includes(url.protocol)) throw new Error('MQTT_URL must use mqtt:// or mqtts://');
  if (url.protocol === 'mqtts:' && !config.caFile) throw new Error('MQTT_CA_FILE is required with mqtts://');
  const client = mqtt.connect(config.url, {
    username: config.username,
    password: config.password,
    connectTimeout: config.connectTimeout,
    reconnectPeriod: config.reconnectPeriod,
    resubscribe: false,
    ...(config.caFile ? { ca: fs.readFileSync(config.caFile), rejectUnauthorized: true } : {}),
  });
  client.on('error', () => logger.warn('MQTT transport error; ingestion unavailable'));
  client.on('close', () => logger.warn('MQTT transport disconnected'));
  client.on('reconnect', () => logger.info('MQTT transport reconnecting'));
  const detach = attachTelemetrySubscriber(client, { logger, onTelemetry, onCamera });
  let stopping = false;
  let ready = false;
  const subscribe = (finish) => {
    const topics = onCamera && config.cameraTopic ? [config.topic, config.cameraTopic] : config.topic;
    const expected = Array.isArray(topics) ? topics.length : 1;
    client.subscribe(topics, { qos: 1 }, (error, grants) => {
      if (stopping) return;
      const rejected = error || grants?.length !== expected || grants.some((grant) => grant.qos !== 1);
      if (rejected) {
        if (!ready) finish(new Error('MQTT subscription rejected'));
        else logger.warn('MQTT resubscription rejected; ingestion unavailable');
        return;
      }
      if (!ready) {
        ready = true;
        finish();
      } else {
        logger.info('MQTT transport reconnected and subscription restored');
      }
    });
  };
  let onConnect;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('MQTT connection/subscription timed out')), config.connectTimeout);
      const onError = () => finish(new Error('MQTT connection/subscription failed'));
      const onClose = () => finish(new Error('MQTT disconnected before subscription was ready'));
      const finish = (error) => {
        clearTimeout(timer);
        client.removeListener('error', onError);
        client.removeListener('close', onClose);
        if (error) reject(error);
        else resolve();
      };
      onConnect = () => {
        if (!stopping) subscribe(finish);
      };
      client.once('error', onError);
      client.once('close', onClose);
      client.on('connect', onConnect);
    });
    logger.info('MQTT transport connected and subscribed; receipt alone does not confirm persistence');
    let stopPromise;
    return {
      client,
      async stop() {
        if (!stopPromise) stopPromise = (async () => {
          stopping = true;
          client.removeListener('connect', onConnect);
          const draining = detach();
          try { await client.endAsync(true); } finally { await draining; }
        })();
        await stopPromise;
      },
    };
  } catch (error) {
    stopping = true;
    client.removeListener('connect', onConnect);
    const draining = detach();
    try { await client.endAsync(true); } finally { await draining; }
    throw error;
  }
}

module.exports = { startMqtt };
