const { DataTypes } = require('sequelize');
const migration = require('../src/migrations/20261106000000-create-auth-tokens');

test('creates hashed refresh/reset token storage with expiry and consumption indexes', async () => {
  const queryInterface = {
    createTable: jest.fn().mockResolvedValue(undefined),
    addIndex: jest.fn().mockResolvedValue(undefined),
  };
  await migration.up(queryInterface, DataTypes);

  const [, columns] = queryInterface.createTable.mock.calls[0];
  expect(queryInterface.createTable.mock.calls[0][0]).toBe('auth_tokens');
  expect(columns.token_hash).toEqual(expect.objectContaining({ type: DataTypes.CHAR(64), unique: true }));
  expect(columns.expires_at.allowNull).toBe(false);
  expect(columns.consumed_at.allowNull).toBe(true);
  expect(queryInterface.addIndex.mock.calls.map(([, fields]) => fields)).toEqual([
    ['user_id', 'purpose', 'consumed_at'],
    ['expires_at'],
  ]);
});

test('drops only the auth token table on rollback', async () => {
  const queryInterface = { dropTable: jest.fn().mockResolvedValue(undefined) };
  await migration.down(queryInterface);
  expect(queryInterface.dropTable).toHaveBeenCalledWith('auth_tokens');
});
