module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    if (!tables.includes('tagged_plants')) await queryInterface.createTable('tagged_plants', {
      id: { type: Sequelize.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true, allowNull: false },
      uuid: { type: Sequelize.UUID, allowNull: false, unique: true },
      tag_code: { type: Sequelize.STRING(40), allowNull: false, unique: true },
      species_id: {
        type: Sequelize.INTEGER.UNSIGNED, allowNull: false,
        references: { model: 'species', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      },
      initial_record_id: {
        type: Sequelize.INTEGER.UNSIGNED, allowNull: false, unique: true,
        references: { model: 'plant_records', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      },
      status: { type: Sequelize.ENUM('active', 'retired'), allowNull: false, defaultValue: 'active' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
    const columns = await queryInterface.describeTable('plant_records');
    if (!columns.tagged_plant_id) {
      // TiDB cannot add a new column and its foreign key in the same ALTER TABLE statement.
      await queryInterface.addColumn('plant_records', 'tagged_plant_id', {
        type: Sequelize.INTEGER.UNSIGNED, allowNull: true,
      });
      await queryInterface.addIndex('plant_records', ['tagged_plant_id'], { name: 'plant_records_tagged_plant_id' });
      await queryInterface.addConstraint('plant_records', {
        fields: ['tagged_plant_id'], type: 'foreign key', name: 'plant_records_tagged_plant_fk',
        references: { table: 'tagged_plants', field: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      });
    }

    const [records] = await queryInterface.sequelize.query(
      "SELECT id, species_id FROM plant_records WHERE status = 'approved' AND species_id IS NOT NULL ORDER BY id ASC",
    );
    for (const record of records) {
      const [existing] = await queryInterface.sequelize.query(
        'SELECT id FROM tagged_plants WHERE initial_record_id = ? LIMIT 1',
        { replacements: [record.id] },
      );
      if (existing.length) continue;
      const uuid = require('node:crypto').randomUUID();
      const [result] = await queryInterface.sequelize.query(
        'INSERT INTO tagged_plants (uuid, tag_code, species_id, initial_record_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())',
        { replacements: [uuid, `NIAH-PLANT-${String(record.id).padStart(4, '0')}`, record.species_id, record.id, 'active'] },
      );
      await queryInterface.sequelize.query(
        'UPDATE plant_records SET tagged_plant_id = ?, qr_code_payload = ? WHERE id = ?',
        { replacements: [result.insertId, `neuon:plant:${uuid}`, record.id] },
      );
    }
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('plant_records', 'plant_records_tagged_plant_id');
    await queryInterface.removeColumn('plant_records', 'tagged_plant_id');
    await queryInterface.dropTable('tagged_plants');
  },
};
