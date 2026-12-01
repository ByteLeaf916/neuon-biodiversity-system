const { loadEnv } = require('../src/config/env');
const { createDatabase, startDatabase, stopDatabase } = require('../src/config/database');

async function main() {
  const config = loadEnv();
  const database = createDatabase({ ...config.database, encryptionKey: config.encryptionKey });
  try {
    await startDatabase(database);
    console.info('MySQL connection verified');
  } finally {
    await stopDatabase(database);
  }
}

main().catch(() => {
  console.error('MySQL check failed; check DB configuration and service availability');
  process.exitCode = 1;
});
