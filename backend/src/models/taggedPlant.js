const { DataTypes } = require('sequelize');

function defineTaggedPlant(sequelize) {
  return sequelize.define('TaggedPlant', {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    uuid: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, allowNull: false, unique: true },
    tagCode: { type: DataTypes.STRING(40), allowNull: false, unique: true, field: 'tag_code' },
    speciesId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, field: 'species_id' },
    initialRecordId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, unique: true, field: 'initial_record_id' },
    status: { type: DataTypes.ENUM('active', 'retired'), allowNull: false, defaultValue: 'active' },
  }, { tableName: 'tagged_plants', underscored: true, timestamps: true });
}

module.exports = { defineTaggedPlant };
