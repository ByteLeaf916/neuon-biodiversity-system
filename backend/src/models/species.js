const { DataTypes } = require('sequelize');

const CONSERVATION_STATUSES = [
  'Critically Endangered',
  'Endangered',
  'Vulnerable',
  'Least Concern',
];

function defineSpecies(sequelize) {
  return sequelize.define('Species', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
    },
    plantCode: {
      type: DataTypes.STRING(40),
      allowNull: false,
      unique: true,
      field: 'plant_code',
    },
    commonName: {
      type: DataTypes.STRING(120),
      allowNull: false,
      field: 'common_name',
    },
    scientificName: {
      type: DataTypes.STRING(160),
      allowNull: false,
      unique: true,
      field: 'scientific_name',
    },
    family: {
      type: DataTypes.STRING(120),
      allowNull: false,
      defaultValue: 'Unclassified',
    },
    conservationStatus: {
      type: DataTypes.ENUM(...CONSERVATION_STATUSES),
      allowNull: false,
      defaultValue: 'Vulnerable',
      field: 'conservation_status',
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: '',
    },
    ecologicalInfo: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'ecological_info',
    },
    culturalSignificance: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'cultural_significance',
    },
    imageUrl: {
      type: DataTypes.STRING(500),
      allowNull: true,
      field: 'image_url',
    },
  }, {
    tableName: 'species',
    underscored: true,
    timestamps: true,
  });
}

module.exports = { defineSpecies, CONSERVATION_STATUSES };