const migration = require('../src/migrations/20261016120000-create-users-and-roles');
const { ROLE_DEFINITIONS } = require('../src/models');

test('creates roles before users and seeds the agreed roles', async () => {
  const queryInterface = {
    createTable: jest.fn().mockResolvedValue(undefined),
    bulkInsert: jest.fn().mockResolvedValue(undefined),
    addIndex: jest.fn().mockResolvedValue(undefined),
  };

  await migration.up(queryInterface, require('sequelize'));

  expect(queryInterface.createTable.mock.calls.map(([table]) => table)).toEqual(['roles', 'users']);
  expect(queryInterface.bulkInsert).toHaveBeenCalledWith(
    'roles',
    expect.arrayContaining(ROLE_DEFINITIONS.map(expect.objectContaining)),
  );
  expect(queryInterface.addIndex).toHaveBeenCalledWith('users', ['email'], {
    unique: true,
    name: 'users_email_unique',
  });
});

test('drops users before roles when rolling back', async () => {
  const queryInterface = { dropTable: jest.fn().mockResolvedValue(undefined) };

  await migration.down(queryInterface);

  expect(queryInterface.dropTable.mock.calls).toEqual([['users'], ['roles']]);
});
