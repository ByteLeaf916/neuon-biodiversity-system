const migration = require('../src/migrations/20261016220000-create-audit-logs');
const { DataTypes } = require('sequelize');

test('creates an indexed audit log table referencing users with nullable history links', async () => {
  const queryInterface = {
    createTable: jest.fn().mockResolvedValue(undefined),
    addIndex: jest.fn().mockResolvedValue(undefined),
  };

  await migration.up(queryInterface, DataTypes);

  expect(queryInterface.createTable).toHaveBeenCalledWith(
    'audit_logs',
    expect.objectContaining({
      action: expect.objectContaining({ allowNull: false }),
      actor_user_id: expect.objectContaining({
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      }),
      target_user_id: expect.objectContaining({
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      }),
      metadata: expect.objectContaining({ allowNull: true }),
    }),
  );
  expect(queryInterface.addIndex.mock.calls.map(([table, fields]) => [table, fields])).toEqual([
    ['audit_logs', ['action', 'created_at']],
    ['audit_logs', ['actor_user_id', 'created_at']],
    ['audit_logs', ['target_user_id', 'created_at']],
  ]);
});

test('drops only the audit log table on rollback', async () => {
  const queryInterface = { dropTable: jest.fn().mockResolvedValue(undefined) };

  await migration.down(queryInterface);

  expect(queryInterface.dropTable).toHaveBeenCalledWith('audit_logs');
});
