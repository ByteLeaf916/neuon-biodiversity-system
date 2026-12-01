const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
jest.mock('mqtt', () => ({ connect: jest.fn() }));
const mqtt = require('mqtt');
const { startMqtt } = require('../src/iot/mqttClient');

const config = {
  url: 'mqtt://unused.invalid', topic: 'devices/+/telemetry', connectTimeout: 100, reconnectPeriod: 1000,
};
const logger = { info: jest.fn(), warn: jest.fn() };
let client;

beforeEach(() => {
  client = new EventEmitter();
  client.endAsync = jest.fn().mockResolvedValue();
  client.subscribe = jest.fn((_topic, _options, callback) => callback(null, [{ qos: 1 }]));
  mqtt.connect.mockReturnValue(client);
});

test('only reports success after connection and accepted subscription', async () => {
  const pending = startMqtt(config, { logger });
  expect(mqtt.connect).toHaveBeenCalledWith(config.url, expect.objectContaining({
    reconnectPeriod: 1000,
    resubscribe: false,
  }));
  expect(logger.info).not.toHaveBeenCalled();
  client.emit('connect');
  const runtime = await pending;
  expect(logger.info).toHaveBeenCalledTimes(1);
  expect(client.subscribe).toHaveBeenCalledWith(config.topic, { qos: 1 }, expect.any(Function));
  await runtime.stop();
  expect(client.endAsync).toHaveBeenCalledWith(true);
  expect(client.listenerCount('message')).toBe(0);
  expect(client.listenerCount('connect')).toBe(0);
});

test('loads the configured CA and keeps certificate verification enabled for MQTT TLS', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'neuon-mqtt-ca-'));
  const caFile = path.join(directory, 'ca.crt');
  fs.writeFileSync(caFile, 'synthetic-test-ca');
  try {
    const pending = startMqtt({ ...config, url: 'mqtts://broker.example.org:8883', caFile }, { logger });
    expect(mqtt.connect).toHaveBeenCalledWith('mqtts://broker.example.org:8883', expect.objectContaining({
      ca: Buffer.from('synthetic-test-ca'), rejectUnauthorized: true,
    }));
    client.emit('connect');
    await (await pending).stop();
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects MQTT TLS without a trusted CA', async () => {
  await expect(startMqtt({ ...config, url: 'mqtts://broker.example.org:8883' }, { logger }))
    .rejects.toThrow(/MQTT_CA_FILE/);
});

test('reconnects and verifies the subscription again after a post-start disconnect', async () => {
  const pending = startMqtt(config, { logger });
  client.emit('connect');
  const runtime = await pending;

  client.emit('close');
  client.emit('reconnect');
  client.emit('connect');

  expect(client.subscribe).toHaveBeenCalledTimes(2);
  expect(logger.info).toHaveBeenCalledWith('MQTT transport reconnecting');
  expect(logger.info).toHaveBeenCalledWith('MQTT transport reconnected and subscription restored');
  await runtime.stop();
});

test('reports rejected resubscriptions without claiming ingestion is restored', async () => {
  const pending = startMqtt(config, { logger });
  client.emit('connect');
  const runtime = await pending;
  client.subscribe.mockImplementation((_topic, _options, callback) => callback(null, [{ qos: 128 }]));

  client.emit('connect');

  expect(logger.warn).toHaveBeenCalledWith('MQTT resubscription rejected; ingestion unavailable');
  expect(logger.info).not.toHaveBeenCalledWith('MQTT transport reconnected and subscription restored');
  await runtime.stop();
});

test('connection errors reject and close the client', async () => {
  const pending = startMqtt(config, { logger });
  client.emit('error', new Error('test failure'));
  await expect(pending).rejects.toThrow('failed');
  expect(client.endAsync).toHaveBeenCalled();
  expect(logger.info).not.toHaveBeenCalled();
});

test('subscription rejection is not treated as ingestion success', async () => {
  client.subscribe.mockImplementation((_topic, _options, callback) => callback(null, [{ qos: 128 }]));
  const pending = startMqtt(config, { logger });
  client.emit('connect');
  await expect(pending).rejects.toThrow('rejected');
  expect(logger.info).not.toHaveBeenCalled();
});

test('a downgraded QoS subscription is rejected rather than claiming QoS 1', async () => {
  client.subscribe.mockImplementation((_topic, _options, callback) => callback(null, [{ qos: 0 }]));
  const pending = startMqtt(config, { logger });
  client.emit('connect');
  await expect(pending).rejects.toThrow('rejected');
  expect(client.endAsync).toHaveBeenCalledWith(true);
});

test('a broker that never responds times out and releases listeners', async () => {
  await expect(startMqtt({ ...config, connectTimeout: 10 }, { logger })).rejects.toThrow('timed out');
  expect(client.endAsync).toHaveBeenCalled();
  expect(client.listenerCount('connect')).toBe(0);
  expect(client.listenerCount('message')).toBe(0);
});

test('subscribes to the camera topic too when camera ingestion is enabled and verifies every grant', async () => {
  client.subscribe = jest.fn((_topics, _options, callback) => callback(null, [{ qos: 1 }, { qos: 1 }]));
  const cameraConfig = { ...config, cameraTopic: 'devices/+/camera' };
  const pending = startMqtt(cameraConfig, { logger, onCamera: jest.fn() });
  client.emit('connect');
  const runtime = await pending;
  expect(client.subscribe).toHaveBeenCalledWith(
    [cameraConfig.topic, cameraConfig.cameraTopic], { qos: 1 }, expect.any(Function),
  );
  await runtime.stop();
});

test('fails startup if the broker grants fewer topics than requested', async () => {
  client.subscribe = jest.fn((_topics, _options, callback) => callback(null, [{ qos: 1 }]));
  const pending = startMqtt({ ...config, cameraTopic: 'devices/+/camera' }, { logger, onCamera: jest.fn() });
  client.emit('connect');
  await expect(pending).rejects.toThrow('MQTT subscription rejected');
});
