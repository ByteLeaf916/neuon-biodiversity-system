const { createBiodiversityService } = require('../src/services/biodiversityService');

const observation = {
  latitude: 3.8,
  longitude: 113.7,
  locationZone: 'Synthetic test zone',
  botanistName: 'Synthetic Botanist',
  submittedById: 7,
};

test('approval creates a stable tagged plant and follow-up observations join its timeline', async () => {
  const service = createBiodiversityService();
  const initial = await service.createPlantRecord({ ...observation, speciesId: 1 });
  const approval = await service.reviewPlantRecord(initial.id, {
    decision: 'approved', speciesId: 1, reviewerId: 9,
    reviewerName: 'Synthetic Officer', comments: 'Verified',
  });

  expect(approval.taggedPlant).toEqual(expect.objectContaining({
    tagCode: 'NIAH-PLANT-0001', speciesId: 1, initialRecordId: initial.id,
  }));
  expect(approval.record.qrCodePayload).toBe(`neuon:plant:${approval.taggedPlant.uuid}`);

  const followUp = await service.createPlantRecord({
    ...observation,
    clientUuid: '746dbfa4-436b-4c47-a6d8-2469b01f3ca9',
    taggedPlantUuid: approval.taggedPlant.uuid,
    heightCm: 135,
  });
  expect(followUp.speciesId).toBe(1);
  expect(followUp.taggedPlantId).toBe(approval.taggedPlant.id);
  await service.reviewPlantRecord(followUp.id, {
    decision: 'approved', speciesId: 1, reviewerId: 9,
    reviewerName: 'Synthetic Officer', comments: 'Follow-up verified',
  });

  const timeline = await service.getTaggedPlantByUuid(approval.taggedPlant.uuid);
  expect(timeline.qrCodePayload).toBe(`neuon:plant:${approval.taggedPlant.uuid}`);
  expect(timeline.observations).toHaveLength(2);
  const registry = await service.listTaggedPlants({ speciesId: 1 });
  expect(registry).toEqual([expect.objectContaining({
    tagCode: 'NIAH-PLANT-0001', observationCount: 2,
    registeredLocation: 'Synthetic test zone', hasLocationConflict: false,
  })]);
});

test('does not create a physical tag for an approved unidentified observation', async () => {
  const service = createBiodiversityService();
  const initial = await service.createPlantRecord({ ...observation, scientificNameGuess: 'Unknown species' });
  const approval = await service.reviewPlantRecord(initial.id, {
    decision: 'approved', reviewerId: 9, reviewerName: 'Synthetic Officer', comments: null,
  });
  expect(approval.taggedPlant).toBeNull();
});
