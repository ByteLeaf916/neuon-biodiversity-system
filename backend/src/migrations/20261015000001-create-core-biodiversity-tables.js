'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('species', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      plant_code: {
        type: Sequelize.STRING(40),
        allowNull: false,
        unique: true,
      },
      common_name: {
        type: Sequelize.STRING(120),
        allowNull: false,
      },
      scientific_name: {
        type: Sequelize.STRING(160),
        allowNull: false,
        unique: true,
      },
      family: {
        type: Sequelize.STRING(120),
        allowNull: false,
        defaultValue: 'Unclassified',
      },
      conservation_status: {
        type: Sequelize.ENUM(
          'Critically Endangered',
          'Endangered',
          'Vulnerable',
          'Least Concern'
        ),
        allowNull: false,
        defaultValue: 'Vulnerable',
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      ecological_info: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      cultural_significance: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      image_url: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.createTable('plant_records', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      client_uuid: {
        type: Sequelize.UUID,
        allowNull: false,
        unique: true,
      },
      species_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'species', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      submitted_by_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
      },
      botanist_name: {
        type: Sequelize.STRING(120),
        allowNull: false,
        defaultValue: 'Field Botanist',
      },
      scientific_name_guess: {
        type: Sequelize.STRING(160),
        allowNull: true,
      },
      location_zone: {
        type: Sequelize.STRING(120),
        allowNull: false,
        defaultValue: 'Zone A',
      },
      latitude: {
        type: Sequelize.DECIMAL(10, 7),
        allowNull: false,
      },
      longitude: {
        type: Sequelize.DECIMAL(10, 7),
        allowNull: false,
      },
      height_cm: {
        type: Sequelize.DECIMAL(7, 2),
        allowNull: true,
      },
      morphology_notes: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      photo_url: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      qr_code_payload: {
        type: Sequelize.STRING(120),
        allowNull: false,
        unique: true,
      },
      status: {
        type: Sequelize.ENUM('pending', 'approved', 'rejected'),
        allowNull: false,
        defaultValue: 'pending',
      },
      observed_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.createTable('reviews', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      plant_record_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'plant_records', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      reviewer_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
      },
      reviewer_name: {
        type: Sequelize.STRING(120),
        allowNull: false,
        defaultValue: 'Conservation Officer',
      },
      decision: {
        type: Sequelize.ENUM('approved', 'rejected'),
        allowNull: false,
      },
      comments: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      reviewed_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('reviews');
    await queryInterface.dropTable('plant_records');
    await queryInterface.dropTable('species');
  },
};
