// Only Sequelize CLI loads this file; the application never imports it.
const { loadEnv } = require('./env');
const { databaseOptions } = require('./database');
const config = loadEnv();

module.exports = { [config.nodeEnv]: databaseOptions(config.database) };
