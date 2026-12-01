const { DataTypes } = require('sequelize');
const migration = require('../src/migrations/20261106000001-encrypt-plant-record-coordinates');
const { decryptField } = require('../src/services/fieldEncryptionService');

test('coordinate migration converts existing values to decryptable ciphertext', async () => {
  const key = Buffer.alloc(32, 6).toString('base64url');
  const previousKey = process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY = key;
  const queryInterface = {
    sequelize: {
      query: jest.fn().mockResolvedValue([{
        id: 8, latitude: '3.8124000', longitude: '113.7705000',
      }]),
    },
    changeColumn: jest.fn().mockResolvedValue(undefined),
    bulkUpdate: jest.fn().mockResolvedValue(undefined),
  };
  try {
    await migration.up(queryInterface, DataTypes);
    const [, values, where] = queryInterface.bulkUpdate.mock.calls[0];
    expect(where).toEqual({ id: 8 });
    expect(decryptField(values.latitude, key)).toBe('3.8124000');
    expect(decryptField(values.longitude, key)).toBe('113.7705000');
    expect(queryInterface.changeColumn).toHaveBeenCalledTimes(2);
  } finally {
    if (previousKey === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = previousKey;
  }
});
