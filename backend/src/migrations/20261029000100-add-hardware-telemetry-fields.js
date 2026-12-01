module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('telemetry_readings', 'observed_at', { type: Sequelize.DATE(3), allowNull: true });
    await queryInterface.changeColumn('telemetry_readings', 'temperature_c', { type: Sequelize.DOUBLE, allowNull: true });
    await queryInterface.changeColumn('telemetry_readings', 'relative_humidity_pct', { type: Sequelize.DOUBLE, allowNull: true });

    const columns = {
      sequence_number: { type: Sequelize.BIGINT.UNSIGNED, allowNull: true },
      event: { type: Sequelize.STRING(32), allowNull: true },
      uptime_seconds: { type: Sequelize.BIGINT.UNSIGNED, allowNull: true },
      rssi_dbm: { type: Sequelize.SMALLINT, allowNull: true },
      ldr1_raw: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      ldr2_raw: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      ldr3_raw: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      ldr1_pct: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      ldr2_pct: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      ldr3_pct: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      ldr1_state: { type: Sequelize.STRING(16), allowNull: true },
      ldr2_state: { type: Sequelize.STRING(16), allowNull: true },
      ldr3_state: { type: Sequelize.STRING(16), allowNull: true },
      light_max_raw: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      imu_ok: { type: Sequelize.BOOLEAN, allowNull: true },
      tilt_degrees: { type: Sequelize.DOUBLE, allowNull: true },
      jolt_peak_ms2: { type: Sequelize.DOUBLE, allowNull: true },
      soil_raw: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      soil_pct: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      raining: { type: Sequelize.BOOLEAN, allowNull: true },
      local_alert: { type: Sequelize.BOOLEAN, allowNull: true },
    };
    for (const [name, definition] of Object.entries(columns)) {
      await queryInterface.addColumn('telemetry_readings', name, definition);
    }
  },

  async down(queryInterface, Sequelize) {
    const columns = [
      'sequence_number', 'event', 'uptime_seconds', 'rssi_dbm',
      'ldr1_raw', 'ldr2_raw', 'ldr3_raw', 'ldr1_pct', 'ldr2_pct', 'ldr3_pct',
      'ldr1_state', 'ldr2_state', 'ldr3_state', 'light_max_raw', 'imu_ok',
      'tilt_degrees', 'jolt_peak_ms2', 'soil_raw', 'soil_pct', 'raining', 'local_alert',
    ];
    for (const name of columns) await queryInterface.removeColumn('telemetry_readings', name);
    await queryInterface.changeColumn('telemetry_readings', 'observed_at', { type: Sequelize.DATE(3), allowNull: false });
    await queryInterface.changeColumn('telemetry_readings', 'temperature_c', { type: Sequelize.DOUBLE, allowNull: false });
    await queryInterface.changeColumn('telemetry_readings', 'relative_humidity_pct', { type: Sequelize.DOUBLE, allowNull: false });
  },
};
