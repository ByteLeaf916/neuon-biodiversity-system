const request = require('supertest');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');

function productionApp() {
  const config = readEnv({
    NODE_ENV: 'production',
    CORS_ORIGIN: 'https://app.example.org',
    TRUST_PROXY: '1',
    DB_ENABLED: 'true',
    JWT_SECRET: 'synthetic-production-test-secret-over-32-bytes',
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64url'),
  });
  return createApp(config);
}

test('production HTTP requests fail closed and HTTPS requests retain security headers', async () => {
  const app = productionApp();
  const insecure = await request(app).get('/api/health').expect(426);
  expect(insecure.body.error.code).toBe('HTTPS_REQUIRED');

  const secure = await request(app)
    .get('/api/health')
    .set('X-Forwarded-Proto', 'https')
    .expect(200);
  expect(secure.headers['strict-transport-security']).toBeTruthy();
  expect(secure.headers['x-powered-by']).toBeUndefined();
  expect(secure.body).toEqual({ status: 'ok' });
});

test('production responses include baseline browser security headers', async () => {
  const response = await request(productionApp())
    .get('/api/health')
    .set('X-Forwarded-Proto', 'https')
    .expect(200);
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
});
