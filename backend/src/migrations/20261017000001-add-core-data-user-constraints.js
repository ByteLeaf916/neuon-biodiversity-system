'use strict';

module.exports = {
  async up(queryInterface) {
    await queryInterface.addConstraint('plant_records', {
      fields: ['submitted_by_id'], type: 'foreign key', name: 'plant_records_submitted_by_fk',
      references: { table: 'users', field: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL',
    });
    await queryInterface.addConstraint('reviews', {
      fields: ['reviewer_id'], type: 'foreign key', name: 'reviews_reviewer_fk',
      references: { table: 'users', field: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL',
    });
  },
  async down(queryInterface) {
    await queryInterface.removeConstraint('reviews', 'reviews_reviewer_fk');
    await queryInterface.removeConstraint('plant_records', 'plant_records_submitted_by_fk');
  },
};
