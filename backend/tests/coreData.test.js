const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { readEnv } = require('../src/config/env');
const { createBiodiversityService } = require('../src/services/biodiversityService');

const authConfig = {
  jwtSecret: 'synthetic-core-data-secret-at-least-32-bytes',
  jwtIssuer: 'test-issuer',
  jwtAudience: 'test-audience',
};

describe('Species, PlantRecord, Review, and CSV Export API', () => {
  let app;
  let token;
  let users;

  beforeEach(() => {
    const activeUser = {
      id: 1,
      email: 'admin@example.org',
      displayName: 'Test Administrator',
      isActive: true,
      role: { key: 'administrator', name: 'Administrator' },
    };
    users = new Map([[String(activeUser.id), activeUser]]);
    token = tokenFor(activeUser);
    app = createApp(readEnv({ NODE_ENV: 'test' }), {
      User: { findByPk: jest.fn(async (id) => users.get(String(id)) || null) },
      Role: {},
      AuditLog: { create: jest.fn().mockResolvedValue({}) },
      authConfig,
      biodiversityService: createBiodiversityService(),
    });
  });

  function tokenFor(user) {
    return jwt.sign({ sub: String(user.id) }, authConfig.jwtSecret, {
      algorithm: 'HS256', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience,
    });
  }

  function api(method, path) {
    return request(app)[method](path).set('Authorization', `Bearer ${token}`);
  }

  test('requires authentication and enforces role-scoped, server-derived field identity', async () => {
    await request(app).get('/api/species').expect(401);

    const botanist = {
      id: 2,
      email: 'botanist@example.org',
      displayName: 'Field Botanist',
      isActive: true,
      role: { key: 'botanist', name: 'Botanist' },
    };
    users.set(String(botanist.id), botanist);
    token = tokenFor(botanist);

    await api('post', '/api/species')
      .send({ plantCode: 'FORBIDDEN', commonName: 'No', scientificName: 'No access' })
      .expect(403);

    const created = await api('post', '/api/plant-records')
      .send({
        speciesId: 1,
        botanistName: 'Spoofed User',
        submittedById: 999,
        locationZone: 'Zone A',
        latitude: 3.8124,
        longitude: 113.7705,
      })
      .expect(201);
    expect(created.body.data).toEqual(expect.objectContaining({
      submittedById: botanist.id,
      botanistName: botanist.displayName,
    }));

    const listed = await api('get', '/api/plant-records').expect(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].submittedById).toBe(botanist.id);
  });

  test('lists seeded species and supports search and status filters', async () => {
    const all = await api('get', '/api/species').expect(200);
    expect(all.body.data).toHaveLength(3);

    const filtered = await api('get', '/api/species')
      .query({ search: 'rafflesia', status: 'Critically Endangered' })
      .expect(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].plantCode).toBe('PL-NIAH-001');
  });

  test('creates, updates, and deletes a species while rejecting duplicates', async () => {
    const created = await api('post', '/api/species')
      .send({
        plantCode: 'PL-NIAH-004',
        commonName: 'Bornean Ironwood',
        scientificName: 'Eusideroxylon zwageri',
        family: 'Lauraceae',
        conservationStatus: 'Vulnerable',
        description: 'Durable timber tree native to Borneo.',
        imageUrl: 'https://example.com/ironwood.jpg',
      })
      .expect(201);

    expect(created.body.data.id).toBeDefined();
    const speciesId = created.body.data.id;

    // Duplicate code should fail with 409
    const duplicate = await api('post', '/api/species')
      .send({
        plantCode: 'PL-NIAH-004',
        commonName: 'Another Tree',
        scientificName: 'Another scientificus',
      })
      .expect(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_SPECIES');

    // Update species
    const updated = await api('put', `/api/species/${speciesId}`)
      .send({ conservationStatus: 'Endangered' })
      .expect(200);
    expect(updated.body.data.conservationStatus).toBe('Endangered');

    const uploadedImagePath = '/api/uploads/images/11111111-1111-4111-8111-111111111111.jpg';
    const imageUpdated = await api('put', `/api/species/${speciesId}`)
      .send({ imageUrl: uploadedImagePath })
      .expect(200);
    expect(imageUpdated.body.data.imageUrl).toBe(uploadedImagePath);

    // Delete species
    await api('delete', `/api/species/${speciesId}`).expect(204);
    await api('get', `/api/species/${speciesId}`).expect(404);
  });

  test('creates online plant records, reviews/approves/rejects, and exports safe CSV', async () => {
    const photos = [
      '/api/uploads/images/11111111-1111-4111-8111-111111111111.jpg',
      '/api/uploads/images/22222222-2222-4222-8222-222222222222.png',
    ];
    const recordRes = await api('post', '/api/plant-records')
      .send({
        speciesId: 1,
        botanistName: '=cmd|\'/C calc\'!A0', // Test CSV formula injection protection
        locationZone: 'Zone A',
        latitude: 3.8124,
        longitude: 113.7705,
        heightCm: 85.5,
        morphologyNotes: 'Healthy specimen near cave trail',
        photoUrls: photos,
      })
      .expect(201);

    const recordId = recordRes.body.data.id;
    expect(recordRes.body.data.status).toBe('pending');
    expect(recordRes.body.data.qrCodePayload).toMatch(/^neuon:record:/);
    expect(recordRes.body.data.photoUrls).toEqual(photos);
    expect(recordRes.body.data.photoUrl).toBe(photos[0]);

    const approved = await api('patch', `/api/plant-records/${recordId}/approve`)
      .send({
        reviewerName: 'Dr. Sarah Chen',
        comments: 'Verified taxonomy via photograph',
      })
      .expect(200);

    expect(approved.body.data.record.status).toBe('approved');
    expect(approved.body.data.review.decision).toBe('approved');

    const csvRes = await api('get', '/api/reports/biodiversity.csv')
      .query({ status: 'approved' })
      .expect(200);

    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('RecordID,ClientUUID,Status,PlantCode');
    expect(csvRes.text).toContain('PL-NIAH-001');
    expect(csvRes.text).toContain('Test Administrator');
    expect(csvRes.text).not.toContain('cmd');
  });
});
