const { DataTypes } = require('sequelize');
const { decryptField, encryptField } = require('../services/fieldEncryptionService');

const RECORD_STATUSES = ['pending', 'approved', 'rejected'];

function definePlantRecord(sequelize, { encryptionKey } = {}) {
  return sequelize.define('PlantRecord', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
    },
    clientUuid: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
      unique: true,
      field: 'client_uuid',
    },
    speciesId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      field: 'species_id',
    },
    taggedPlantId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      field: 'tagged_plant_id',
    },
    submittedById: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      field: 'submitted_by_id',
    },
    botanistName: {
      type: DataTypes.STRING(120),
      allowNull: false,
      defaultValue: 'Field Botanist',
      field: 'botanist_name',
    },
    scientificNameGuess: {
      type: DataTypes.STRING(160),
      allowNull: true,
      field: 'scientific_name_guess',
    },
    locationZone: {
      type: DataTypes.STRING(120),
      allowNull: false,
      defaultValue: 'Zone A',
      field: 'location_zone',
    },
    latitude: {
      type: DataTypes.STRING(256),
      allowNull: false,
      get() {
        return Number(decryptField(this.getDataValue('latitude'), encryptionKey));
      },
      set(value) {
        this.setDataValue('latitude', encryptField(value, encryptionKey));
      },
    },
    longitude: {
      type: DataTypes.STRING(256),
      allowNull: false,
      get() {
        return Number(decryptField(this.getDataValue('longitude'), encryptionKey));
      },
      set(value) {
        this.setDataValue('longitude', encryptField(value, encryptionKey));
      },
    },
    heightCm: {
      type: DataTypes.DECIMAL(7, 2),
      allowNull: true,
      field: 'height_cm',
    },
    morphologyNotes: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'morphology_notes',
    },
    photoUrl: {
      type: DataTypes.STRING(500),
      allowNull: true,
      field: 'photo_url',
    },
    photoUrls: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: [],
      field: 'photo_urls',
    },
    qrCodePayload: {
      type: DataTypes.STRING(120),
      allowNull: false,
      unique: true,
      field: 'qr_code_payload',
    },
    status: {
      type: DataTypes.ENUM(...RECORD_STATUSES),
      allowNull: false,
      defaultValue: 'pending',
    },
    observedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: 'observed_at',
    },
  }, {
    tableName: 'plant_records',
    underscored: true,
    timestamps: true,
  });
}

module.exports = { definePlantRecord, RECORD_STATUSES };
