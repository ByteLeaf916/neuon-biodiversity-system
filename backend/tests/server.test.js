jest.mock('../src/iot/mqttClient', () => ({ startMqtt: jest.fn() }));
jest.mock('../src/config/database', () => ({ createDatabase: jest.fn(), startDatabase: jest.fn(), stopDatabase: jest.fn() }));
jest.mock('../src/models', () => ({ initializeModels: jest.fn() }));
const { startMqtt } = require('../src/iot/mqttClient');
const { createDatabase, startDatabase, stopDatabase } = require('../src/config/database');
const { initializeModels } = require('../src/models');
const { startServer } = require('../src/server');
const { readEnv } = require('../src/config/env');

test('REST starts and shuts down when optional MQTT fails', async () => {
  startMqtt.mockRejectedValue(new Error('broker unavailable'));
  createDatabase.mockReturnValue({});
  startDatabase.mockResolvedValue();
  initializeModels.mockReturnValue({});
  const config = readEnv({ NODE_ENV: 'test', MQTT_ENABLED: 'true', DB_ENABLED: 'true', JWT_SECRET: 'synthetic-test-secret-at-least-32-bytes', ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64url') });
  config.port = 0; // OS-allocated port only for this lifecycle test.
  const logger = { info: jest.fn(), warn: jest.fn() };
  const runtime = await startServer(config, logger);
  try {
    const response = await fetch(`http://127.0.0.1:${runtime.server.address().port}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(runtime.mqtt).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('MQTT unavailable'));
  } finally {
    await runtime.stop();
    await runtime.stop();
  }
  expect(runtime.server.listening).toBe(false);
});

test('MQTT is drained before the database closes, including repeated shutdown calls', async () => {
  const events = [];
  createDatabase.mockReturnValue({});
  startDatabase.mockResolvedValue();
  initializeModels.mockReturnValue({});
  const mqttStop = jest.fn(async () => { await new Promise(setImmediate); events.push('mqtt-drained'); });
  startMqtt.mockResolvedValue({ stop: mqttStop });
  stopDatabase.mockImplementation(async () => { events.push('database-closed'); });
  const config = readEnv({ NODE_ENV: 'test', MQTT_ENABLED: 'true', DB_ENABLED: 'true', JWT_SECRET: 'synthetic-test-secret-at-least-32-bytes', ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64url') });
  config.port = 0;
  const runtime = await startServer(config, { info: jest.fn(), warn: jest.fn() });
  expect(startDatabase).toHaveBeenCalled();
  expect(startMqtt).toHaveBeenCalledWith(config.mqtt, expect.objectContaining({ onTelemetry: expect.any(Function) }));
  await Promise.all([runtime.stop(), runtime.stop()]);
  expect(events).toEqual(['mqtt-drained', 'database-closed']);
  expect(mqttStop).toHaveBeenCalledTimes(1);
});

test('database startup failure releases resources without MQTT or HTTP startup', async () => {
  startMqtt.mockClear();
  createDatabase.mockReturnValue({});
  startDatabase.mockRejectedValue(new Error('unavailable'));
  const config = readEnv({ NODE_ENV: 'test', DB_ENABLED: 'true', JWT_SECRET: 'synthetic-test-secret-at-least-32-bytes', ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64url') });
  await expect(startServer(config)).rejects.toThrow('unavailable');
  expect(startMqtt).not.toHaveBeenCalled();
});

test('Socket.IO rejects application connections until authentication exists', async () => {
  const config = readEnv({ NODE_ENV: 'test' });
  config.port = 0;
  const runtime = await startServer(config, { info: jest.fn(), warn: jest.fn() });
  const socket = new WebSocket(`ws://127.0.0.1:${runtime.server.address().port}/socket.io/?EIO=4&transport=websocket`);
  try {
    const packet = await new Promise((resolve, reject) => {
      socket.addEventListener('error', () => reject(new Error('WebSocket connection failed')));
      socket.addEventListener('message', (event) => {
        if (event.data.startsWith('0')) socket.send('40');
        else if (event.data.startsWith('44')) resolve(JSON.parse(event.data.slice(2)));
        else if (event.data.startsWith('40')) reject(new Error('Unauthenticated socket accepted'));
      });
    });
    expect(packet.message).toBe('Realtime authentication is not implemented');
  } finally {
    socket.close();
    await runtime.stop();
  }
});
