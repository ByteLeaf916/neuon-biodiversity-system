module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('telemetry_readings', {
      id: { type: Sequelize.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      device_id: {
        type: Sequelize.STRING(64), allowNull: false,
        references: { model: 'devices', key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT',
      },
      message_id: { type: Sequelize.UUID, allowNull: false },
      schema_version: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      observed_at: { type: Sequelize.DATE(3), allowNull: false },
      received_at: { type: Sequelize.DATE(3), allowNull: false },
      temperature_c: { type: Sequelize.DOUBLE, allowNull: false },
      relative_humidity_pct: { type: Sequelize.DOUBLE, allowNull: false },
    }, {
      charset: 'utf8mb4', collate: 'utf8mb4_bin',
      uniqueKeys: { telemetry_device_message_unique: { fields: ['device_id', 'message_id'] } },
    });
  },
  async down(queryInterface) { await queryInterface.dropTable('telemetry_readings'); },
};
