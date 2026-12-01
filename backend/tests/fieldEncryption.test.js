const { Sequelize } = require('sequelize');
const { defineModels } = require('../src/models');
const { decryptField, encryptField } = require('../src/services/fieldEncryptionService');

const key = Buffer.alloc(32, 7).toString('base64url');

test('AES-256-GCM encrypts fields with randomized authenticated ciphertext', () => {
  const first = encryptField('3.8124', key);
  const second = encryptField('3.8124', key);

  expect(first).not.toContain('3.8124');
  expect(first).not.toBe(second);
  expect(decryptField(first, key)).toBe('3.8124');
  expect(() => decryptField(first, Buffer.alloc(32, 8).toString('base64url'))).toThrow();
  expect(() => decryptField(`${first.slice(0, -1)}x`, key)).toThrow();
  expect(() => encryptField('3.8124', 'invalid')).toThrow(/ENCRYPTION_KEY/);
});

test('plant record coordinates persist encrypted while model access returns numbers', async () => {
  const sequelize = new Sequelize('biodiversity_test', 'test_user', 'test_password', {
    dialect: 'mysql',
    logging: false,
  });
  try {
    const { PlantRecord } = defineModels(sequelize, { encryptionKey: key });
    const record = PlantRecord.build({ latitude: 3.8124, longitude: 113.7705 });
    expect(record.getDataValue('latitude')).toMatch(/^v1\./);
    expect(record.getDataValue('longitude')).toMatch(/^v1\./);
    expect(record.latitude).toBe(3.8124);
    expect(record.longitude).toBe(113.7705);
    expect(record.toJSON()).toEqual(expect.objectContaining({
      latitude: 3.8124,
      longitude: 113.7705,
    }));
    expect(() => defineModels(sequelize).PlantRecord.build({ latitude: 3, longitude: 4 }))
      .toThrow(/ENCRYPTION_KEY/);
  } finally {
    await sequelize.close();
  }
});
