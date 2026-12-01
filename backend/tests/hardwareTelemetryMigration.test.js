const { DataTypes } = require('sequelize');
const migration = require('../src/migrations/20261029000100-add-hardware-telemetry-fields');

test('adds nullable hardware fields and permits missing device observation time', async () => {
  const queryInterface = {
    changeColumn: jest.fn().mockResolvedValue(undefined),
    addColumn: jest.fn().mockResolvedValue(undefined),
  };

  await migration.up(queryInterface, DataTypes);

  expect(queryInterface.changeColumn).toHaveBeenCalledWith(
    'telemetry_readings', 'observed_at', expect.objectContaining({ allowNull: true }),
  );
  expect(queryInterface.changeColumn).toHaveBeenCalledWith(
    'telemetry_readings', 'temperature_c', expect.objectContaining({ allowNull: true }),
  );
  expect(queryInterface.addColumn).toHaveBeenCalledWith(
    'telemetry_readings', 'sequence_number', expect.objectContaining({ allowNull: true }),
  );
  expect(queryInterface.addColumn).toHaveBeenCalledWith(
    'telemetry_readings', 'local_alert', expect.objectContaining({ allowNull: true }),
  );
  expect(queryInterface.addColumn).toHaveBeenCalledTimes(21);
});

test('removes hardware fields before restoring version-one nullability', async () => {
  const queryInterface = {
    removeColumn: jest.fn().mockResolvedValue(undefined),
    changeColumn: jest.fn().mockResolvedValue(undefined),
  };

  await migration.down(queryInterface, DataTypes);

  expect(queryInterface.removeColumn).toHaveBeenCalledTimes(21);
  expect(queryInterface.changeColumn).toHaveBeenCalledWith(
    'telemetry_readings', 'observed_at', expect.objectContaining({ allowNull: false }),
  );
});
