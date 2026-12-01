const { Sequelize } = require('sequelize');
const { initModels } = require('../models');

function databaseOptions(config) {
  if (!config.username || !config.password) {
    throw new Error('Set DB_USER and DB_PASSWORD before connecting to MySQL');
  }
  return {
    dialect: 'mysql',
    host: config.host,
    port: config.port,
    database: config.name,
    username: config.username,
    password: config.password,
    logging: false,
    dialectOptions: {
      connectTimeout: 5000,
      ...(config.ssl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
    },
    pool: { max: 5, min: 0, acquire: 10000, idle: 10000 },
  };
}

function createDatabase(config) {
  const sequelize = new Sequelize(databaseOptions(config));
  initModels(sequelize, { encryptionKey: config.encryptionKey });
  return sequelize;
}

async function startDatabase(database) {
  await database.authenticate();
}

async function stopDatabase(database) {
  await database.close();
}

module.exports = { databaseOptions, createDatabase, startDatabase, stopDatabase };
