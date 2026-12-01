const { loadEnv } = require('../src/config/env');
const { createDatabase } = require('../src/config/database');
const { initializeModels } = require('../src/models');

async function provisionDevice(config, id, name) {
  if (config.nodeEnv !== 'development') throw new Error('Device provisioning is development-only');
  if (!config.database.enabled || !/^[A-Za-z0-9-]{1,64}$/.test(id || '')) throw new Error('Supply a valid device ID with DB_ENABLED=true');
  if (name && name.length > 120) throw new Error('Device name exceeds 120 characters');
  const database = createDatabase({ ...config.database, encryptionKey: config.encryptionKey });
  try {
    await database.authenticate();
    const { Device } = initializeModels(database, { encryptionKey: config.encryptionKey });
    await Device.findOrCreate({ where: { id }, defaults: { name: name || null, enabled: true } });
  } finally { await database.close(); }
}

if (require.main === module) {
  provisionDevice(loadEnv(), process.argv[2], process.argv[3]).then(() => {
    console.log('Development device provisioned; existing devices were not re-enabled');
  }).catch(() => { console.error('Device provisioning failed; check configuration and migrations'); process.exitCode = 1; });
}

module.exports = { provisionDevice };
