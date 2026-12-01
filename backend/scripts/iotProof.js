const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const dotenv = require('dotenv');
const mqtt = require('mqtt');
const {
  root, proofDirectory, readProofEnvironment, readUpgradeableProofEnvironment, proofConfig,
} = require('./proofConfig');
const { createDatabase } = require('../src/config/database');
const { initializeModels } = require('../src/models');
const { startServer } = require('../src/server');
const { provisionDevice } = require('./provisionDevice');
const { sameReading } = require('../src/services/telemetryService');
const { validateTelemetry } = require('../src/validators/telemetry');
const { ensureMqttTls } = require('./mqttTls');

const secret = () => randomBytes(32).toString('hex');

function ensureProofJwtSecret(file, createSecret = secret) {
  const text = fs.readFileSync(file, 'utf8');
  const env = dotenv.parse(text);
  if (env.JWT_SECRET) {
    if (Buffer.byteLength(env.JWT_SECRET, 'utf8') < 32) throw new Error('Existing proof JWT_SECRET is too short');
    return false;
  }
  const separator = text.endsWith('\n') ? '' : '\n';
  fs.appendFileSync(file, `${separator}JWT_SECRET=${createSecret()}\n`, { encoding: 'utf8', mode: 0o600 });
  return true;
}

function ensureProofEncryptionKey(file, createKey = () => randomBytes(32).toString('base64url')) {
  const text = fs.readFileSync(file, 'utf8');
  const env = dotenv.parse(text);
  if (env.ENCRYPTION_KEY) {
    const key = Buffer.from(env.ENCRYPTION_KEY, 'base64url');
    if (key.length !== 32 || key.toString('base64url') !== env.ENCRYPTION_KEY) {
      throw new Error('Existing proof ENCRYPTION_KEY is invalid');
    }
    return false;
  }
  const separator = text.endsWith('\n') ? '' : '\n';
  fs.appendFileSync(file, `${separator}ENCRYPTION_KEY=${createKey()}\n`, { encoding: 'utf8', mode: 0o600 });
  return true;
}

function ensureProofHardwareContract(backendFile, aclFile) {
  let changed = false;
  let backendText = fs.readFileSync(backendFile, 'utf8');
  if (/^MQTT_TOPIC=/m.test(backendText)) {
    const updated = backendText.replace(/^MQTT_TOPIC=.*$/m, 'MQTT_TOPIC=niah/devices/+/telemetry');
    changed = changed || updated !== backendText;
    backendText = updated;
  } else {
    backendText += `${backendText.endsWith('\n') ? '' : '\n'}MQTT_TOPIC=niah/devices/+/telemetry\n`;
    changed = true;
  }
  fs.writeFileSync(backendFile, backendText, { encoding: 'utf8', mode: 0o600 });

  const aclText = fs.readFileSync(aclFile, 'utf8');
  const updatedAcl = aclText.replace(/topic (read|write) devices\//g, 'topic $1 niah/devices/');
  if (updatedAcl !== aclText) {
    fs.writeFileSync(aclFile, updatedAcl, { encoding: 'utf8', mode: 0o644 });
    changed = true;
  }
  return changed;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error('Proof subprocess failed')));
  });
}

function compose(args) {
  return run('docker', ['compose', '--env-file', path.join(proofDirectory, 'compose.env'), '-f', path.join(root, 'compose.iot-proof.yaml'), ...args]);
}

async function setup() {
  // Check availability before writing credentials; never overwrite existing secrets/data.
  await run('docker', ['info', '--format', '{{.ServerVersion}}']);
  if (fs.existsSync(proofDirectory)) throw new Error('Proof setup exists; reuse it rather than rotating credentials against an existing MySQL volume');
  fs.mkdirSync(proofDirectory, { recursive: true });
  const dbPassword = secret();
  const backendPassword = secret();
  const publisherPassword = secret();
  const unknownPassword = secret();
  const write = (file, text) => fs.writeFileSync(path.join(proofDirectory, file), text, { mode: 0o600 });
  write('compose.env', `PROOF_DB_PASSWORD=${dbPassword}\nPROOF_DB_ROOT_PASSWORD=${secret()}\n`);
  const caFile = path.join(proofDirectory, 'tls', 'ca.crt');
  write('backend.env', `NODE_ENV=development\nHOST=127.0.0.1\nPORT=13000\nDB_ENABLED=true\nDB_HOST=127.0.0.1\nDB_PORT=13306\nDB_NAME=biodiversity_mqtt_proof\nDB_USER=biodiversity_proof\nDB_PASSWORD=${dbPassword}\nJWT_SECRET=${secret()}\nENCRYPTION_KEY=${randomBytes(32).toString('base64url')}\nMQTT_ENABLED=true\nMQTT_URL=mqtts://127.0.0.1:18884\nMQTT_CA_FILE=${caFile}\nMQTT_USERNAME=proof-backend\nMQTT_PASSWORD=${backendPassword}\nMQTT_TOPIC=niah/devices/+/telemetry\n`);
  write('publisher.env', `MQTT_USERNAME=proof-device-001\nMQTT_PASSWORD=${publisherPassword}\nUNKNOWN_MQTT_USERNAME=proof-unknown\nUNKNOWN_MQTT_PASSWORD=${unknownPassword}\n`);
  write('mosquitto.conf', 'listener 8883\nallow_anonymous false\npassword_file /mosquitto/config/passwords\nacl_file /mosquitto/config/acl\ncafile /mosquitto/config/tls/ca.crt\ncertfile /mosquitto/config/tls/server.crt\nkeyfile /mosquitto/config/tls/server.key\ntls_version tlsv1.2\n');
  write('acl', 'user proof-backend\ntopic read niah/devices/+/telemetry\nuser proof-device-001\ntopic write niah/devices/proof-device-001/telemetry\nuser proof-unknown\ntopic write niah/devices/proof-unknown/telemetry\n');
  write('passwords', `proof-backend:${backendPassword}\nproof-device-001:${publisherPassword}\nproof-unknown:${unknownPassword}\n`);
  try {
    await ensureMqttTls(proofDirectory);
    await run('docker', ['run', '--rm', '--user', '0', '--mount', `type=bind,source=${proofDirectory},target=/proof`, 'eclipse-mosquitto:2', 'mosquitto_passwd', '-U', '/proof/passwords']);
    // Broker container needs to read the generated password file; host directory stays local.
    fs.chmodSync(path.join(proofDirectory, 'passwords'), 0o644);
    fs.chmodSync(path.join(proofDirectory, 'acl'), 0o644);
    fs.chmodSync(path.join(proofDirectory, 'mosquitto.conf'), 0o644);
  } catch (error) {
    fs.unlinkSync(path.join(proofDirectory, 'passwords'));
    throw error;
  }
  console.log('Ignored local proof credentials generated; all publisher readings are synthetic development fixtures');
}

async function publishAndCheck(publisher, models, deviceId, payload) {
  const deadline = Date.now() + 10000;
  let timer;
  const confirmation = async () => {
    const reading = validateTelemetry({ deviceId, payload });
    if (!reading) throw new Error('Proof fixture does not satisfy the telemetry contract');
    await publisher.publishAsync(`niah/devices/${deviceId}/telemetry`, JSON.stringify(payload), { qos: 1, retain: false });
    do {
      const row = await models.TelemetryReading.findOne({ where: { deviceId, messageId: reading.messageId } });
      if (Date.now() >= deadline) break;
      if (row) {
        if (!sameReading(row, reading)) throw new Error('Stored reading does not match fixture');
        return row;
      }
      await delay(100);
    } while (Date.now() < deadline);
    throw new Error('MySQL row was not confirmed within ten seconds');
  };
  try {
    return await Promise.race([
      confirmation(),
      new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('MySQL row was not confirmed within ten seconds')), 10000); }),
    ]);
  } finally { clearTimeout(timer); }
}

function fixture(deviceId = 'proof-device-001') {
  return {
    schema_version: 2,
    message_id: randomUUID(),
    device_id: deviceId,
    seq: 42,
    event: 'periodic',
    uptime_s: 3600,
    rssi: -58,
    temp_c: 28.4,
    humidity: 76,
    ldr1: 1262,
    ldr2: 1336,
    ldr3: 1860,
    ldr1_pct: 100,
    ldr2_pct: 99,
    ldr3_pct: 101,
    ldr1_state: 'normal',
    ldr2_state: 'normal',
    ldr3_state: 'normal',
    light_max: 1860,
    imu_ok: true,
    tilt_deg: 0.4,
    jolt_peak: 0.6,
    soil_raw: 3050,
    soil_pct: 50,
    raining: false,
    local_alert: false,
  };
}

async function connectPublisher(config, unknown = false) {
  const env = dotenv.parse(fs.readFileSync(path.join(proofDirectory, 'publisher.env')));
  return mqtt.connectAsync(config.mqtt.url, {
    username: unknown ? env.UNKNOWN_MQTT_USERNAME : env.MQTT_USERNAME,
    password: unknown ? env.UNKNOWN_MQTT_PASSWORD : env.MQTT_PASSWORD,
    ca: fs.readFileSync(config.mqtt.caFile), rejectUnauthorized: true,
    reconnectPeriod: 0, connectTimeout: 5000,
  });
}

async function check(integration = false) {
  const config = proofConfig();
  let runtime;
  let publisher;
  let unknown;
  let failure;
  let restoreDevice;
  const database = createDatabase({ ...config.database, encryptionKey: config.encryptionKey });
  try {
    await database.authenticate();
    const models = initializeModels(database, { encryptionKey: config.encryptionKey });
    if (integration) {
      const indexes = await database.getQueryInterface().showIndex('telemetry_readings');
      if (!indexes.some((index) => index.unique && index.fields.map((field) => field.attribute).join(',') === 'device_id,message_id')) {
        throw new Error('The database replay uniqueness constraint is missing');
      }
    }
    const device = await models.Device.findByPk('proof-device-001');
    if (!device?.enabled) throw new Error('Provision the enabled proof device first');
    if (integration) {
      config.port = 0;
      runtime = await startServer(config);
      if (!runtime.mqtt) throw new Error('Real MQTT subscription was not established');
    }
    const received = [];
    runtime?.mqtt.client.on('message', (_topic, buffer) => {
      try { received.push(JSON.parse(buffer.toString()).message_id); } catch { /* Invalid JSON is covered separately in unit tests. */ }
    });
    publisher = await connectPublisher(config);
    const payload = fixture();
    await publishAndCheck(publisher, models, device.id, payload);
    if (integration) {
      await publisher.publishAsync(`niah/devices/${device.id}/telemetry`, JSON.stringify(payload), { qos: 1, retain: false });
      await publisher.publishAsync(`niah/devices/${device.id}/telemetry`, JSON.stringify({ ...payload, temp_c: 99 }), { qos: 1, retain: false });
      const malformed = { ...fixture(), unexpected: true };
      await publisher.publishAsync(`niah/devices/${device.id}/telemetry`, JSON.stringify(malformed), { qos: 1, retain: false });
      unknown = await connectPublisher(config, true);
      const unregistered = fixture('proof-unknown');
      await unknown.publishAsync('niah/devices/proof-unknown/telemetry', JSON.stringify(unregistered), { qos: 1, retain: false });
      const spoofed = fixture('proof-unknown');
      await publisher.publishAsync('niah/devices/proof-unknown/telemetry', JSON.stringify(spoofed), { qos: 1, retain: false });
      // Wait for the expected deliveries, then drain handlers before inspecting rows.
      const deadline = Date.now() + 10000;
      while ((received.filter((id) => id === payload.message_id).length < 3
        || !received.includes(malformed.message_id) || !received.includes(unregistered.message_id)) && Date.now() < deadline) await delay(50);
      if (received.filter((id) => id === payload.message_id).length < 3
        || !received.includes(malformed.message_id) || !received.includes(unregistered.message_id)) throw new Error('Expected negative-case deliveries were not observed');
      // Same-client ordered positive fence verifies the forbidden topic did not arrive.
      const fence = fixture();
      await publishAndCheck(publisher, models, device.id, fence);
      if (received.includes(spoofed.message_id)) throw new Error('Publisher topic ACL allowed a cross-device publication');
      const disabled = fixture();
      await models.Device.update({ enabled: false }, { where: { id: device.id } });
      restoreDevice = () => models.Device.update({ enabled: true }, { where: { id: device.id } });
      await publisher.publishAsync(`niah/devices/${device.id}/telemetry`, JSON.stringify(disabled), { qos: 1, retain: false });
      const disabledDeadline = Date.now() + 10000;
      while (!received.includes(disabled.message_id) && Date.now() < disabledDeadline) await delay(50);
      if (!received.includes(disabled.message_id)) throw new Error('Disabled-device delivery was not observed');
      await runtime.mqtt.stop();
      const messageIds = [payload, malformed, unregistered, spoofed, disabled].map((item) => item.message_id);
      const rows = await models.TelemetryReading.findAll({ where: { messageId: messageIds } });
      const normalizedPayload = validateTelemetry({ deviceId: device.id, payload });
      if (rows.length !== 1 || !sameReading(rows[0], normalizedPayload)) throw new Error('Negative ingestion/ACL checks failed');
      if (await models.TelemetryReading.count({ where: { deviceId: device.id, messageId: payload.message_id } }) !== 1) throw new Error('Duplicate inserted');
    }
  } catch (error) {
    failure = error;
  } finally {
    const results = await Promise.allSettled([publisher?.endAsync(true), unknown?.endAsync(true), runtime?.stop()]);
    if (restoreDevice) results.push(...await Promise.allSettled([restoreDevice()]));
    results.push(...await Promise.allSettled([database.close()]));
    if (!failure && results.some((result) => result.status === 'rejected')) failure = new Error('Proof resource cleanup failed');
  }
  if (failure) throw failure;
  console.log('PASS: synthetic development fixture confirmed in MySQL' + (integration ? '; replay/conflict/malformed/unknown/disabled-device/topic-ACL checks passed' : ''));
}

async function main(command) {
  if (command === 'setup') return setup();
  if (command === 'upgrade') {
    readUpgradeableProofEnvironment();
    const backendFile = path.join(proofDirectory, 'backend.env');
    const jwtChanged = ensureProofJwtSecret(backendFile);
    const encryptionKeyChanged = ensureProofEncryptionKey(backendFile);
    const contractChanged = ensureProofHardwareContract(backendFile, path.join(proofDirectory, 'acl'));
    await ensureMqttTls(proofDirectory);
    const originalBackendText = fs.readFileSync(backendFile, 'utf8');
    let backendText = originalBackendText;
    const caFile = path.join(proofDirectory, 'tls', 'ca.crt');
    const tlsText = backendText
      .replace(/^MQTT_URL=.*$/m, 'MQTT_URL=mqtts://127.0.0.1:18884')
      .replace(/^MQTT_CA_FILE=.*\n?/m, '');
    backendText = `${tlsText.replace(/\s*$/, '\n')}MQTT_CA_FILE=${caFile}\n`;
    fs.writeFileSync(backendFile, backendText, { encoding: 'utf8', mode: 0o600 });
    const brokerFile = path.join(proofDirectory, 'mosquitto.conf');
    fs.writeFileSync(brokerFile, 'listener 8883\nallow_anonymous false\npassword_file /mosquitto/config/passwords\nacl_file /mosquitto/config/acl\ncafile /mosquitto/config/tls/ca.crt\ncertfile /mosquitto/config/tls/server.crt\nkeyfile /mosquitto/config/tls/server.key\ntls_version tlsv1.2\n', { encoding: 'utf8', mode: 0o644 });
    const changed = jwtChanged || encryptionKeyChanged || contractChanged || backendText !== originalBackendText;
    console.log(changed ? 'Existing ignored proof configuration upgraded' : 'Proof configuration already current');
    return;
  }
  if (command === 'up') return compose(['up', '-d', '--wait']);
  if (command === 'down') return compose(['down']); // Preserve the proof volume.
  if (command === 'migrate') return run(process.execPath, [path.join(root, 'backend/node_modules/sequelize-cli/lib/sequelize'), 'db:migrate'], { cwd: path.join(root, 'backend'), env: { ...process.env, ...readProofEnvironment() } });
  if (command === 'provision') return provisionDevice(proofConfig(), 'proof-device-001', 'Synthetic development publisher; not an ESP32');
  if (command === 'check') return check();
  if (command === 'integration') return check(true);
  if (command === 'start') {
    const runtime = await startServer(proofConfig());
    const shutdown = () => {
      const deadline = setTimeout(() => process.exit(1), 10000);
      deadline.unref();
      runtime.stop().then(() => clearTimeout(deadline)).catch(() => { console.error('Proof shutdown failed'); process.exitCode = 1; });
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    return;
  }
  throw new Error('Unknown proof command');
}

if (require.main === module) {
  main(process.argv[2]).catch(() => {
    console.error('MQTT proof failed. Check Docker, isolated setup files, migrations, provisioning, and backend subscription. No persistence success is claimed.');
    process.exitCode = 1;
  });
}

module.exports = {
  publishAndCheck, fixture, ensureProofJwtSecret, ensureProofEncryptionKey,
  ensureProofHardwareContract, main,
};
