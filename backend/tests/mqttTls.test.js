const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { certificateHosts } = require('../scripts/mqttTls');

test('broker certificate includes loopback, localhost, and the configured LAN IPv4', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'neuon-mqtt-tls-'));
  try {
    fs.writeFileSync(path.join(directory, 'compose.env'), 'PROOF_MQTT_LAN_BIND=192.168.10.25\n');
    expect(certificateHosts(directory)).toBe('IP:127.0.0.1,IP:192.168.10.25,DNS:localhost');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('broker certificate generation rejects an invalid LAN binding', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'neuon-mqtt-tls-'));
  try {
    fs.writeFileSync(path.join(directory, 'compose.env'), 'PROOF_MQTT_LAN_BIND=not-an-ip\n');
    expect(() => certificateHosts(directory)).toThrow(/IPv4/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
