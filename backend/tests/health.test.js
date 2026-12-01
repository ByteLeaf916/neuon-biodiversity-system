const request = require('supertest');
const express = require('express');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');
const { errorHandler } = require('../src/middleware/errorHandler');

describe('REST foundation without external services', () => {
  const app = createApp(readEnv({ NODE_ENV: 'test' }));

  test('creates an Express app without listening', () => {
    expect(typeof app).toBe('function');
  });

  test('health is public process liveness', async () => {
    const response = await request(app).get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  test('unknown API routes return consistent JSON', async () => {
    const response = await request(app).get('/api/missing').expect(404);
    expect(response.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  test('malformed JSON is rejected without echoing input', async () => {
    const response = await request(app).post('/api/missing')
      .set('Content-Type', 'application/json').send('{"password":').expect(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(response.body)).not.toContain('password');
  });

  test('oversized JSON is rejected', async () => {
    const response = await request(app).post('/api/missing')
      .send({ value: 'x'.repeat(101 * 1024) }).expect(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  test('only configured browser origins receive CORS permission', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const denied = await request(app).get('/api/health').set('Origin', 'https://untrusted.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('unexpected async errors do not expose internals', async () => {
    const failingApp = express();
    failingApp.get('/fail', async () => { throw new Error('sensitive-internal-detail'); });
    failingApp.use(errorHandler);
    const response = await request(failingApp).get('/fail').expect(500);
    expect(response.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  });

  test('API rate limiting responds with JSON while health stays available', async () => {
    const limitedApp = createApp(readEnv({ NODE_ENV: 'test' }));
    for (let index = 0; index < 100; index += 1) {
      await request(limitedApp).get('/api/missing').expect(404);
    }
    const response = await request(limitedApp).get('/api/missing').expect(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
    await request(limitedApp).get('/api/health').expect(200);
  });
});
