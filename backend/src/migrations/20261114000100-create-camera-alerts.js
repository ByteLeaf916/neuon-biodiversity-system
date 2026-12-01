module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('camera_alerts', {
      id: { type: Sequelize.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      device_id: {
        type: Sequelize.STRING(64), allowNull: false,
        references: { model: 'devices', key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT',
      },
      message_id: { type: Sequelize.UUID, allowNull: false },
      schema_version: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      event: { type: Sequelize.STRING(32), allowNull: false },
      model: { type: Sequelize.STRING(64), allowNull: false },
      person_count: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      tool_count: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      animal_count: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      confidence: { type: Sequelize.DOUBLE, allowNull: false },
      labels: { type: Sequelize.JSON, allowNull: false },
      node_event: { type: Sequelize.STRING(32), allowNull: true },
      received_at: { type: Sequelize.DATE(3), allowNull: false },
    }, {
      charset: 'utf8mb4', collate: 'utf8mb4_bin',
      uniqueKeys: { camera_alert_device_message_unique: { fields: ['device_id', 'message_id'] } },
    });
    await queryInterface.addIndex('camera_alerts', ['received_at'], { name: 'camera_alerts_received_at' });
  },
  async down(queryInterface) { await queryInterface.dropTable('camera_alerts'); },
};
