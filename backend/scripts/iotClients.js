// Adds broker users and topic permissions for the physical ESP32 node and the AI camera service
// to the isolated local proof broker, and registers the node in MySQL. Development only.
// Never rotates existing credentials: a user that already exists is left untouched.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { root, proofDirectory, readProofEnvironment, proofConfig } = require('./proofConfig');
const { provisionDevice } = require('./provisionDevice');

const NODE_ID = 'node-001';
const CLIENTS = [
  {
    user: NODE_ID,
    envPrefix: 'NODE',
    acl: [
      `topic write niah/devices/${NODE_ID}/telemetry`,
      `topic write niah/devices/${NODE_ID}/status`,
      `topic read niah/devices/${NODE_ID}/cmd`,
    ],
  },
  {
    user: 'proof-camera',
    envPrefix: 'CAMERA',
    acl: [
      `topic write niah/devices/${NODE_ID}/camera`,
      `topic write niah/devices/${NODE_ID}/cmd`,
      `topic read niah/devices/${NODE_ID}/telemetry`,
    ],
  },
];

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error('Subprocess failed'))));
  });
}

function compose(args) {
  return run('docker', [
    'compose', '--env-file', path.join(proofDirectory, 'compose.env'),
    '-f', path.join(root, 'compose.iot-proof.yaml'), ...args,
  ]);
}

// Lets the backend subscribe to camera alerts without widening any other permission.
function ensureBackendCameraRead(aclText) {
  const line = 'topic read niah/devices/+/camera';
  if (aclText.includes(line)) return aclText;
  const anchor = 'topic read niah/devices/+/telemetry';
  if (!aclText.includes(anchor)) throw new Error('Proof ACL does not have the expected backend stanza; run proof:upgrade first');
  return aclText.replace(anchor, `${anchor}\n${line}`);
}

function hasUser(passwordsText, user) {
  return passwordsText.split(/\r?\n/).some((entry) => entry.startsWith(`${user}:`));
}

async function main() {
  readProofEnvironment();
  const aclFile = path.join(proofDirectory, 'acl');
  const passwordsFile = path.join(proofDirectory, 'passwords');
  const clientsFile = path.join(proofDirectory, 'iot-clients.env');

  let acl = ensureBackendCameraRead(fs.readFileSync(aclFile, 'utf8'));
  const issued = [];
  for (const client of CLIENTS) {
    if (hasUser(fs.readFileSync(passwordsFile, 'utf8'), client.user)) {
      console.log(`Broker user ${client.user} already exists; its password was not changed`);
      continue;
    }
    const password = randomBytes(24).toString('hex');
    // -b hashes just this entry and leaves the other users' hashes alone.
    await run('docker', [
      'run', '--rm', '--user', '0', '--mount', `type=bind,source=${proofDirectory},target=/proof`,
      'eclipse-mosquitto:2', 'mosquitto_passwd', '-b', '/proof/passwords', client.user, password,
    ]);
    if (!acl.includes(`user ${client.user}\n`)) acl = `${acl.replace(/\s*$/, '\n')}user ${client.user}\n${client.acl.join('\n')}\n`;
    issued.push(`${client.envPrefix}_MQTT_USER=${client.user}\n${client.envPrefix}_MQTT_PASSWORD=${password}\n`);
  }
  fs.writeFileSync(aclFile, acl, { encoding: 'utf8', mode: 0o644 });
  fs.chmodSync(passwordsFile, 0o644);
  if (issued.length) {
    const previous = fs.existsSync(clientsFile) ? fs.readFileSync(clientsFile, 'utf8').replace(/\s*$/, '\n') : '';
    fs.writeFileSync(clientsFile, previous + issued.join(''), { encoding: 'utf8', mode: 0o600 });
    console.log(`New credentials written to ${clientsFile} (ignored by git). They are not printed.`);
  }

  await provisionDevice(proofConfig(), NODE_ID, 'NodeMCU ESP32 field node');
  console.log(`Device ${NODE_ID} is registered; an existing disabled device stays disabled`);
  // "up" re-applies the published port setting (PROOF_MQTT_BIND); the files are reread on start.
  await compose(['up', '-d', '--force-recreate', '--wait', 'mosquitto']);
  console.log('Broker restarted with the updated users and permissions');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`IoT client provisioning failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { ensureBackendCameraRead, hasUser, CLIENTS, NODE_ID };
