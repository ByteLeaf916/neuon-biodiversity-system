module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('plant_records', 'photo_urls', {
      type: Sequelize.JSON,
      allowNull: false,
      defaultValue: [],
    });
    await queryInterface.sequelize.query(
      'UPDATE plant_records SET photo_urls = JSON_ARRAY(photo_url) WHERE photo_url IS NOT NULL AND photo_url <> \'\'',
    );
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('plant_records', 'photo_urls');
  },
};
