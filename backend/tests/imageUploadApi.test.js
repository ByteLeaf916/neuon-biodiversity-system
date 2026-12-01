const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');
const { AppError } = require('../src/utils/appError');

const authConfig = { jwtSecret: 'synthetic-upload-test-secret-at-least-32-bytes', jwtIssuer: 'test-issuer', jwtAudience: 'test-audience' };
const user = { id: 1, email: 'botanist@example.org', displayName: 'Botanist', isActive: true, role: { key: 'botanist', name: 'Botanist' } };
const token = jwt.sign({ sub: '1' }, authConfig.jwtSecret, { algorithm: 'HS256', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience });

describe('authenticated image upload API', () => {
  const imageUploadService = { save: jest.fn().mockResolvedValue('6dd42cd1-b902-4096-87db-57e534816b98.jpg'), load: jest.fn() };
  const app = createApp(readEnv({ NODE_ENV: 'test' }), {
    User: { findByPk: jest.fn().mockResolvedValue(user) }, Role: {}, AuditLog: { create: jest.fn() },
    authConfig, imageUploadService,
  });

  test('stores a bounded supported image for an authenticated field user', async () => {
    const response = await request(app).post('/api/uploads/images').set('Authorization', `Bearer ${token}`).set('Content-Type', 'image/jpeg; charset=UTF-8').send(Buffer.from('synthetic-image')).expect(201);
    expect(imageUploadService.save).toHaveBeenCalledWith(expect.any(Buffer), 'image/jpeg');
    expect(response.body.data.photoUrl).toBe('/api/uploads/images/6dd42cd1-b902-4096-87db-57e534816b98.jpg');
  });

  test('requires authentication and returns signature-validation failures', async () => {
    await request(app).post('/api/uploads/images').set('Content-Type', 'image/jpeg').send(Buffer.from('x')).expect(401);
    imageUploadService.save.mockRejectedValueOnce(new AppError(400, 'VALIDATION_ERROR', 'Image content must be JPEG, PNG, or WebP'));
    await request(app).post('/api/uploads/images').set('Authorization', `Bearer ${token}`).set('Content-Type', 'text/plain').send('x').expect(400);
  });

  test('allows generic Android blob transport for signature validation by storage', async () => {
    await request(app).post('/api/uploads/images').set('Authorization', `Bearer ${token}`).set('Content-Type', 'application/octet-stream').send(Buffer.from([0xff, 0xd8, 0xff])).expect(201);
    expect(imageUploadService.save).toHaveBeenCalledWith(expect.any(Buffer), 'application/octet-stream');
  });

  test('passes unknown phone MIME metadata to signature-validated storage', async () => {
    await request(app).post('/api/uploads/images').set('Authorization', `Bearer ${token}`).set('Content-Type', 'image/x-oppo-camera').send(Buffer.from([0xff, 0xd8, 0xff])).expect(201);
    expect(imageUploadService.save).toHaveBeenCalledWith(expect.any(Buffer), 'image/x-oppo-camera');
  });
});
