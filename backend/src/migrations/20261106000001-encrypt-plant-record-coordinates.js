'use strict';

const { QueryTypes } = require('sequelize');
const { decryptField, encryptField } = require('../services/fieldEncryptionService');

const FIELDS = ['latitude', 'longitude'];

async function readCoordinates(queryInterface) {
  return queryInterface.sequelize.query(
    'SELECT `id`, `latitude`, `longitude` FROM `plant_records` ORDER BY `id`',
    { type: QueryTypes.SELECT },
  );
}

module.exports = {
  async up(queryInterface, Sequelize) {
    const key = process.env.ENCRYPTION_KEY;
    const rows = await readCoordinates(queryInterface);
    const encryptedRows = rows.map((row) => ({
      id: row.id,
      latitude: encryptField(row.latitude, key),
      longitude: encryptField(row.longitude, key),
    }));

    for (const field of FIELDS) {
      await queryInterface.changeColumn('plant_records', field, {
        type: Sequelize.STRING(256),
        allowNull: false,
      });
    }
    for (const row of encryptedRows) {
      await queryInterface.bulkUpdate(
        'plant_records',
        { latitude: row.latitude, longitude: row.longitude },
        { id: row.id },
      );
    }
  },

  async down(queryInterface, Sequelize) {
    const key = process.env.ENCRYPTION_KEY;
    const rows = await readCoordinates(queryInterface);
    const decryptedRows = rows.map((row) => ({
      id: row.id,
      latitude: decryptField(row.latitude, key),
      longitude: decryptField(row.longitude, key),
    }));
    for (const row of decryptedRows) {
      await queryInterface.bulkUpdate(
        'plant_records',
        { latitude: row.latitude, longitude: row.longitude },
        { id: row.id },
      );
    }
    await queryInterface.changeColumn('plant_records', 'latitude', {
      type: Sequelize.DECIMAL(10, 7),
      allowNull: false,
    });
    await queryInterface.changeColumn('plant_records', 'longitude', {
      type: Sequelize.DECIMAL(10, 7),
      allowNull: false,
    });
  },
};
