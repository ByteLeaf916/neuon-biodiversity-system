const { randomUUID } = require('node:crypto');
const { AppError } = require('../utils/appError');
const { createObjectStorage } = require('./objectStorage');

const TYPES = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const FILE_PATTERN = /^[0-9a-f-]{36}\.(?:jpg|png|webp)$/;

function matchesSignature(buffer, contentType) {
  if (contentType === 'image/jpeg' || contentType === 'image/jpg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (contentType === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (contentType === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

function detectContentType(buffer, declaredType) {
  const supported = ['image/jpeg', 'image/png', 'image/webp'];
  const normalized = declaredType === 'image/jpg' ? 'image/jpeg' : declaredType;
  if (supported.includes(normalized) && matchesSignature(buffer, normalized)) return normalized;
  return supported.find((type) => matchesSignature(buffer, type));
}

function createImageUploadService(storage = createObjectStorage()) {
  return {
    async save(buffer, contentType) {
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new AppError(400, 'VALIDATION_ERROR', 'Image body is required');
      const detectedType = detectContentType(buffer, contentType);
      if (!detectedType) throw new AppError(400, 'VALIDATION_ERROR', 'Image content must be JPEG, PNG, or WebP');
      const extension = TYPES[detectedType];
      const filename = `${randomUUID()}${extension}`;
      await storage.save(filename, buffer, detectedType);
      return filename;
    },
    async load(filename) {
      if (!FILE_PATTERN.test(filename)) throw new AppError(404, 'NOT_FOUND', 'Image not found');
      return storage.load(filename);
    },
  };
}

module.exports = { createImageUploadService, detectContentType, matchesSignature };
