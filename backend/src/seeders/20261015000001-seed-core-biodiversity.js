'use strict';

module.exports = {
  async up(queryInterface) {
    const now = new Date();
    await queryInterface.bulkInsert('species', [
      {
        plant_code: 'PL-NIAH-001',
        common_name: 'Corpse Flower',
        scientific_name: 'Rafflesia arnoldii',
        family: 'Rafflesiaceae',
        conservation_status: 'Critically Endangered',
        description: 'Famous for producing the largest individual flower on Earth.',
        ecological_info: 'Holoparasitic plant endemic to rainforests of Borneo and Sumatra.',
        cultural_significance: 'Iconic protected flora of Sarawak ecotourism.',
        image_url: 'https://images.unsplash.com/photo-1596726694857-41a4a4d2572b?auto=format&fit=crop&w=600&q=80',
        created_at: now,
        updated_at: now,
      },
      {
        plant_code: 'PL-NIAH-002',
        common_name: 'Engkabang Jantong',
        scientific_name: 'Shorea macrophylla',
        family: 'Dipterocarpaceae',
        conservation_status: 'Vulnerable',
        description: 'Endemic to Borneo, valued for its oil-rich illipe nuts and canopy contributions.',
        ecological_info: 'Riparian and alluvial forest canopy species.',
        cultural_significance: 'Traditional source of engkabang butter for local communities.',
        image_url: 'https://images.unsplash.com/photo-1502082553048-f009c37129b9?auto=format&fit=crop&w=600&q=80',
        created_at: now,
        updated_at: now,
      },
      {
        plant_code: 'PL-NIAH-003',
        common_name: 'Fanged Pitcher Plant',
        scientific_name: 'Nepenthes bicalcarata',
        family: 'Nepenthaceae',
        conservation_status: 'Vulnerable',
        description: 'Distinctive carnivorous pitcher plant with two thorn-like projections.',
        ecological_info: 'Peat swamp forest specialist with mutualistic ant symbiosis.',
        cultural_significance: 'Notable carnivorous flora studied in Niah National Park.',
        image_url: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=600&q=80',
        created_at: now,
        updated_at: now,
      },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete('species', null, {});
  },
};
