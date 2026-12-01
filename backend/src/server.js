const http = require('node:http');
const { createApp } = require('./app');
const { loadEnv } = require('./config/env');
const { createDatabase, startDatabase, stopDatabase } = require('./config/database');
const { initializeSocket, closeSocket } = require('./realtime/socket');
const { startMqtt } = require('./iot/mqttClient');
const { initializeModels } = require('./models');
const { createTelemetryService } = require('./services/telemetryService');
const { createCameraAlertService } = require('./services/cameraAlertService');

async function startServer(config = loadEnv(), logger = console) {
  let database;
  let mqtt;
  let io;
  let models;
  let stopping;
  let server;
  function stop() {
    if (!stopping) stopping = (async () => {
      const results = await Promise.allSettled([
        mqtt?.stop(),
        io ? closeSocket(io) : Promise.resolve(),
      ]);
      if (database) {
        try { await stopDatabase(database); }
        catch (error) { results.push({ status: 'rejected', reason: error }); }
      }
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error('A backend resource failed to close');
      }
    })();
    return stopping;
  }
  try {
    if (config.mqtt.enabled && !config.database.enabled) throw new Error('MQTT ingestion requires MySQL');
    if (config.database.enabled) {
      if (Buffer.byteLength(config.auth.jwtSecret, 'utf8') < 32) {
        throw new Error('Set JWT_SECRET to a random value of at least 32 bytes before starting with MySQL enabled');
      }
      database = createDatabase({ ...config.database, encryptionKey: config.encryptionKey });
      await startDatabase(database);
      models = initializeModels(database, { encryptionKey: config.encryptionKey });
      logger.info('MySQL connection verified');
    } else logger.info('MySQL disabled; REST-only development mode');
    server = http.createServer(createApp(config, {
      sequelize: database,
      ...(models || {}),
      authConfig: config.auth,
      mailConfig: config.mail,
      imageStorageConfig: config.imageStorage,
    }));
    io = initializeSocket(server, config);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.port, config.host, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
    logger.info(`HTTP server listening on port ${server.address().port}`);
    if (config.mqtt.enabled) {
      try {
        mqtt = await startMqtt(config.mqtt, {
          logger,
          onTelemetry: createTelemetryService(models, { logger }),
          onCamera: createCameraAlertService(models, { logger }),
        });
      }
      catch { logger.warn('MQTT unavailable; REST remains running. Restart to retry MQTT.'); }
    } else logger.info('MQTT disabled; no telemetry ingestion');
    return { server, io, database, models, mqtt, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function main() {
  const runtime = await startServer();
  const shutdown = () => {
    const deadline = setTimeout(() => process.exit(1), 10000);
    deadline.unref();
    runtime.stop().then(() => clearTimeout(deadline)).catch(() => {
      console.error('Backend shutdown failed');
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (require.main === module) {
  main().catch(() => {
    console.error('Backend startup failed; check environment and enabled service availability');
    process.exitCode = 1;
  });
}

module.exports = { startServer };
