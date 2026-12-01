const { createRecognitionService, validatePrediction } = require('../src/services/recognitionService');

test('validates detected and rejected plant predictions', () => {
  expect(validatePrediction({ detected: false, message: 'try again', plant_confidence: 0.2 }))
    .toEqual({ detected: false, message: 'try again', plantConfidence: 0.2 });
  expect(validatePrediction({ detected: true, message: 'Plant detected.', species: 'Rafflesia pricei', confidence: 0.91, plant_confidence: 0.98 }))
    .toEqual({ detected: true, message: 'Plant detected.', species: 'Rafflesia pricei', confidence: 0.91, plantConfidence: 0.98 });
  expect(validatePrediction({ detected: true, species: '', confidence: 2, plant_confidence: 1 })).toBeNull();
});

test('proxies an authenticated application image to the configured AI service', async () => {
  const fetchImpl = jest.fn(async (_url, options) => ({
    ok: true,
    json: async () => ({ detected: true, message: 'Plant detected.', species: 'Eurycoma longifolia', confidence: 0.88, plant_confidence: 0.97 }),
    options,
  }));
  const service = createRecognitionService(
    { enabled: true, serviceUrl: 'http://ai.example.test', timeoutMs: 1000 }, { fetchImpl },
  );
  await expect(service.predict(Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg'))
    .resolves.toMatchObject({ detected: true, species: 'Eurycoma longifolia' });
  expect(fetchImpl).toHaveBeenCalledWith('http://ai.example.test/predict', expect.objectContaining({ method: 'POST' }));
});

test('fails clearly when recognition is disabled, invalid, or unavailable', async () => {
  await expect(createRecognitionService().predict(Buffer.from('x'), 'image/jpeg')).rejects.toMatchObject({ status: 503 });
  const configured = createRecognitionService({ enabled: true, serviceUrl: 'http://ai.example.test' });
  await expect(configured.predict(Buffer.alloc(0), 'image/jpeg')).rejects.toMatchObject({ status: 400 });
  const offline = createRecognitionService(
    { enabled: true, serviceUrl: 'http://ai.example.test' },
    { fetchImpl: jest.fn(async () => { throw new Error('offline'); }) },
  );
  await expect(offline.predict(Buffer.from('image'), 'image/png')).rejects.toMatchObject({ status: 502 });
});
