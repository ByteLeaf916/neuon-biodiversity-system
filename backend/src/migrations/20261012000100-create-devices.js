module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('devices', {
      id: { type: Sequelize.STRING(64), primaryKey: true, allowNull: false },
      name: { type: Sequelize.STRING(120), allowNull: true },
      enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_bin' });
  },
  async down(queryInterface) { await queryInterface.dropTable('devices'); },
};
