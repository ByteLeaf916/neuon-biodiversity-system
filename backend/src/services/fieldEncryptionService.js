'use strict';

const crypto = require('node:crypto');

function encryptionKey(encodedKey) {
  if (typeof encodedKey !== 'string') {
    throw new Error('ENCRYPTION_KEY must be configured');
  }
  const key = Buffer.from(encodedKey, 'base64url');
  if (key.length !== 32 || key.toString('base64url') !== encodedKey) {
    throw new Error('ENCRYPTION_KEY must be a base64url-encoded 32-byte key');
  }
  return key;
}

function encryptField(value, encodedKey) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(encodedKey), iv);
  const ciphertext = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`;
}

function decryptField(value, encodedKey) {
  if (typeof value !== 'string') throw new TypeError('Encrypted field must be a string');
  const parts = value.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Encrypted field has an unsupported format');
  }
  const [, encodedIv, encodedTag, encodedCiphertext] = parts;
  const iv = Buffer.from(encodedIv, 'base64url');
  const tag = Buffer.from(encodedTag, 'base64url');
  const ciphertext = Buffer.from(encodedCiphertext, 'base64url');
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Encrypted field is malformed');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(encodedKey), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

module.exports = { encryptionKey, encryptField, decryptField };
