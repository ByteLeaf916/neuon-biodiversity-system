const { Sequelize } = require('sequelize');
const { ROLE_DEFINITIONS, defineModels } = require('../src/models');

describe('user and role models', () => {
  let sequelize;
  let Role;
  let User;

  beforeAll(() => {
    sequelize = new Sequelize('biodiversity_test', 'test_user', 'test_password', {
      dialect: 'mysql',
      logging: false,
    });
    ({ Role, User } = defineModels(sequelize));
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test('defines the three operational roles', () => {
    expect(ROLE_DEFINITIONS.map(({ key }) => key)).toEqual([
      'botanist',
      'conservation_officer',
      'administrator',
    ]);
  });

  test('associates each user with exactly one required role', () => {
    expect(User.associations.role.target).toBe(Role);
    expect(User.rawAttributes.roleId.allowNull).toBe(false);
    expect(Role.associations.users.target).toBe(User);
  });

  test('normalizes email addresses before validating accounts', async () => {
    const user = User.build({
      email: '  Botanist@Example.org ',
      displayName: 'Field Botanist',
      passwordHash: '$2b$12$synthetic-test-hash',
      roleId: 1,
    });

    await user.validate();

    expect(user.email).toBe('botanist@example.org');
    expect(user.isActive).toBe(true);
  });

  test('rejects invalid email addresses and missing role assignments', async () => {
    const user = User.build({
      email: 'not-an-email',
      displayName: 'Field Botanist',
      passwordHash: '$2b$12$synthetic-test-hash',
    });

    await expect(user.validate()).rejects.toMatchObject({
      name: 'SequelizeValidationError',
    });
  });
});
