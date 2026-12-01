const { createImageUploadService, detectContentType, matchesSignature } = require('../src/services/imageUploadService');

describe('image upload signatures', () => {
  test('accepts supported signatures and rejects disguised content', () => {
    expect(matchesSignature(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg')).toBe(true);
    expect(matchesSignature(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpg')).toBe(true);
    expect(matchesSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png')).toBe(true);
    expect(matchesSignature(Buffer.from('RIFF0000WEBP'), 'image/webp')).toBe(true);
    expect(matchesSignature(Buffer.from('<script>'), 'image/jpeg')).toBe(false);
  });

  test('securely identifies supported images sent as generic Android blobs', () => {
    expect(detectContentType(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'application/octet-stream')).toBe('image/jpeg');
    expect(detectContentType(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/x-oppo-camera')).toBe('image/jpeg');
    expect(detectContentType(Buffer.from('<script>'), 'application/octet-stream')).toBeUndefined();
  });

  test('stores validated content through the configured object-storage adapter', async () => {
    const storage = { save: jest.fn(), load: jest.fn() };
    const service = createImageUploadService(storage);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const filename = await service.save(jpeg, 'application/octet-stream');
    expect(filename).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    expect(storage.save).toHaveBeenCalledWith(filename, jpeg, 'image/jpeg');

    storage.load.mockResolvedValue({ buffer: jpeg, contentType: 'image/jpeg' });
    await expect(service.load(filename)).resolves.toEqual({ buffer: jpeg, contentType: 'image/jpeg' });
    await expect(service.load('../outside.jpg')).rejects.toMatchObject({ status: 404 });
  });
});
