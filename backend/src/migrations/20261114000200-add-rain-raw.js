module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('telemetry_readings', 'rain_raw', { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true });
  },
  async down(queryInterface) { await queryInterface.removeColumn('telemetry_readings', 'rain_raw'); },
};
