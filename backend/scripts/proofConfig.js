const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { readEnv } = require('../src/config/env');

const root = path.resolve(__dirname, '../..');
const proofDirectory = path.join(root, '.local/iot-proof');

function readProofEnvironment() {
  const env = dotenv.parse(fs.readFileSync(path.join(proofDirectory, 'backend.env')));
  if (env.NODE_ENV !== 'development' || env.DB_NAME !== 'biodiversity_mqtt_proof'
    || env.DB_USER !== 'biodiversity_proof' || env.DB_HOST !== '127.0.0.1' || env.DB_PORT !== '13306'
    || env.MQTT_URL !== 'mqtts://127.0.0.1:18884'
    || env.MQTT_CA_FILE !== path.join(proofDirectory, 'tls', 'ca.crt')) {
    throw new Error('Proof commands require the isolated loopback proof environment');
  }
  return env;
}

function readUpgradeableProofEnvironment() {
  const env = dotenv.parse(fs.readFileSync(path.join(proofDirectory, 'backend.env')));
  const supportedMqttUrls = ['mqtt://127.0.0.1:11883', 'mqtts://127.0.0.1:18884'];
  if (env.NODE_ENV !== 'development' || env.DB_NAME !== 'biodiversity_mqtt_proof'
    || env.DB_USER !== 'biodiversity_proof' || env.DB_HOST !== '127.0.0.1' || env.DB_PORT !== '13306'
    || !supportedMqttUrls.includes(env.MQTT_URL)) {
    throw new Error('Proof upgrade requires the isolated loopback proof environment');
  }
  return env;
}

function proofConfig() { return readEnv(readProofEnvironment()); }

module.exports = { root, proofDirectory, readProofEnvironment, readUpgradeableProofEnvironment, proofConfig };
