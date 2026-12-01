const { ensureBackendCameraRead, hasUser, CLIENTS, NODE_ID } = require('../scripts/iotClients');

const acl = 'user proof-backend\ntopic read niah/devices/+/telemetry\nuser proof-device-001\ntopic write niah/devices/proof-device-001/telemetry\n';

test('adds camera read permission to the backend stanza once', () => {
  const updated = ensureBackendCameraRead(acl);
  expect(updated).toContain('topic read niah/devices/+/telemetry\ntopic read niah/devices/+/camera\nuser proof-device-001');
  expect(ensureBackendCameraRead(updated)).toBe(updated);
});

test('refuses an ACL without the backend stanza instead of guessing', () => {
  expect(() => ensureBackendCameraRead('user someone\n')).toThrow('proof:upgrade');
});

test('detects existing broker users so passwords are never rotated', () => {
  expect(hasUser('proof-backend:$7$hash\nnode-001:$7$hash\n', 'node-001')).toBe(true);
  expect(hasUser('proof-backend:$7$hash\n', 'node-001')).toBe(false);
  expect(hasUser('node-0010:$7$hash\n', 'node-001')).toBe(false);
});

test('each client is limited to its own device topics and cannot use wildcards', () => {
  const rules = CLIENTS.flatMap((client) => client.acl);
  expect(rules.every((rule) => rule.includes(`niah/devices/${NODE_ID}/`))).toBe(true);
  expect(rules.some((rule) => /[+#]/.test(rule))).toBe(false);
  const node = CLIENTS.find((client) => client.user === NODE_ID);
  expect(node.acl).toEqual([
    `topic write niah/devices/${NODE_ID}/telemetry`,
    `topic write niah/devices/${NODE_ID}/status`,
    `topic read niah/devices/${NODE_ID}/cmd`,
  ]);
  const camera = CLIENTS.find((client) => client.user === 'proof-camera');
  expect(camera.acl.some((rule) => rule.startsWith('topic write') && rule.endsWith('/telemetry'))).toBe(false);
});
