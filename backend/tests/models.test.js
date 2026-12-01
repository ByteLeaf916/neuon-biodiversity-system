const { createDatabase, stopDatabase } = require('../src/config/database');
const { initializeModels } = require('../src/models');

test('model initialization defines associations/indexes without connecting or syncing', async () => {
  const database = createDatabase({ host: 'unused.invalid', port: 3306, name: 'unit_test', username: 'synthetic_user', password: 'synthetic_test_value' });
  const authenticate = jest.spyOn(database, 'authenticate');
  const sync = jest.spyOn(database, 'sync');
  try {
    const { Device, TelemetryReading } = initializeModels(database);
    expect(authenticate).not.toHaveBeenCalled();
    expect(sync).not.toHaveBeenCalled();
    expect(Device.getTableName()).toBe('devices');
    expect(TelemetryReading.rawAttributes.deviceId.references.model).toBe('devices');
    expect(TelemetryReading.rawAttributes.deviceId.onDelete).toBe('RESTRICT');
    expect(TelemetryReading.rawAttributes.observedAt.allowNull).toBe(true);
    expect(TelemetryReading.rawAttributes.temperatureC.allowNull).toBe(true);
    expect(TelemetryReading.rawAttributes.localAlert.field).toBe('local_alert');
    expect(TelemetryReading.options.indexes).toEqual(expect.arrayContaining([expect.objectContaining({ unique: true, fields: ['device_id', 'message_id'] })]));
  } finally { await stopDatabase(database); }
});
