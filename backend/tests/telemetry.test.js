const { EventEmitter } = require('node:events');
const { parseTelemetry, attachTelemetrySubscriber } = require('../src/iot/telemetrySubscriber');

test.each(['broken JSON', 'null', '[]', '42', '"text"'])('rejects invalid envelopes: %s', (input) => {
  expect(parseTelemetry('devices/unit-test/telemetry', Buffer.from(input))).toBeNull();
});

test('detaching stops intake and waits for handlers already in flight', async () => {
  const client = new EventEmitter();
  let finish;
  const handler = jest.fn(() => new Promise((resolve) => { finish = resolve; }));
  const detach = attachTelemetrySubscriber(client, { onTelemetry: handler, logger: { warn: jest.fn(), error: jest.fn() } });
  client.emit('message', 'devices/unit-test/telemetry', Buffer.from('{}'));
  let drained = false;
  const stopping = detach().then(() => { drained = true; });
  client.emit('message', 'devices/unit-test/telemetry', Buffer.from('{}'));
  await new Promise(setImmediate);
  expect(drained).toBe(false);
  expect(handler).toHaveBeenCalledTimes(1);
  finish();
  await stopping;
  expect(drained).toBe(true);
});

test('rejects invalid topics and oversized messages', () => {
  expect(parseTelemetry('devices/+/telemetry', Buffer.from('{}'))).toBeNull();
  expect(parseTelemetry('other/topic', Buffer.from('{}'))).toBeNull();
  expect(parseTelemetry('devices/unit-test/telemetry', Buffer.alloc(102401))).toBeNull();
});

test('parses device identity without treating it as authorized', () => {
  expect(parseTelemetry('devices/unit-test/telemetry', Buffer.from('{"test":true}')))
    .toEqual({ deviceId: 'unit-test', payload: { test: true } });
});

test('parses the confirmed Niah hardware namespace', () => {
  expect(parseTelemetry('niah/devices/node-001/telemetry', Buffer.from('{"schema_version":2}')))
    .toEqual({ deviceId: 'node-001', payload: { schema_version: 2 } });
});

test('malformed payloads and rejected service calls do not escape the subscriber', async () => {
  const client = new EventEmitter();
  const logger = { warn: jest.fn(), error: jest.fn() };
  const handler = jest.fn().mockRejectedValue(new Error('test failure'));
  const detach = attachTelemetrySubscriber(client, { onTelemetry: handler, logger });
  client.emit('message', 'devices/unit-test/telemetry', Buffer.from('broken'));
  expect(handler).not.toHaveBeenCalled();
  client.emit('message', 'devices/unit-test/telemetry', Buffer.from('{}'));
  await new Promise(setImmediate);
  expect(logger.error).toHaveBeenCalledTimes(1);
  detach();
  expect(client.listenerCount('message')).toBe(0);
});

test('without a service, valid messages are explicitly discarded', () => {
  const client = new EventEmitter();
  const logger = { warn: jest.fn() };
  attachTelemetrySubscriber(client, { logger });
  client.emit('message', 'devices/unit-test/telemetry', Buffer.from('{}'));
  expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('discarded'));
});
