'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('auth_tokens', {
      id: { type: Sequelize.BIGINT.UNSIGNED, allowNull: false, autoIncrement: true, primaryKey: true },
      user_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      purpose: { type: Sequelize.ENUM('refresh', 'password_reset'), allowNull: false },
      token_hash: { type: Sequelize.CHAR(64), allowNull: false, unique: true },
      expires_at: { type: Sequelize.DATE, allowNull: false },
      consumed_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('auth_tokens', ['user_id', 'purpose', 'consumed_at'], {
      name: 'auth_tokens_user_purpose_consumed',
    });
    await queryInterface.addIndex('auth_tokens', ['expires_at'], {
      name: 'auth_tokens_expiry',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('auth_tokens');
  },
};
