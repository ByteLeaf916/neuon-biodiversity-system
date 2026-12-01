module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        UPDATE users AS visitor_user
        JOIN roles AS visitor_role ON visitor_user.role_id = visitor_role.id
        JOIN roles AS botanist_role ON botanist_role.key = 'botanist'
        SET visitor_user.role_id = botanist_role.id,
            visitor_user.is_active = FALSE,
            visitor_user.updated_at = CURRENT_TIMESTAMP
        WHERE visitor_role.key = 'visitor_park_guide'
      `, { transaction });
      await queryInterface.bulkDelete(
        'roles',
        { key: 'visitor_park_guide' },
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    const [roles] = await queryInterface.sequelize.query(
      "SELECT id FROM roles WHERE `key` = 'visitor_park_guide' LIMIT 1",
    );
    if (!roles.length) {
      await queryInterface.bulkInsert('roles', [{
        key: 'visitor_park_guide',
        name: 'Visitor/Park Guide',
        description: 'Legacy read-only role retained only when rolling back.',
        created_at: new Date(),
        updated_at: new Date(),
      }]);
    }
  },
};
