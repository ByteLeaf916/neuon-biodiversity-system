const { AppError } = require('../utils/appError');

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function validatePrediction(value) {
  if (!value || typeof value !== 'object' || typeof value.detected !== 'boolean') return null;
  const plantConfidence = Number(value.plant_confidence);
  if (!Number.isFinite(plantConfidence) || plantConfidence < 0 || plantConfidence > 1) return null;
  if (!value.detected) {
    return {
      detected: false,
      message: typeof value.message === 'string' ? value.message : 'Plant not detected.',
      plantConfidence,
    };
  }
  const confidence = Number(value.confidence);
  if (typeof value.species !== 'string' || !value.species.trim() || value.species.length > 128
    || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) return null;
  return {
    detected: true,
    message: typeof value.message === 'string' ? value.message : 'Plant detected.',
    species: value.species.trim(),
    confidence,
    plantConfidence,
  };
}

function createRecognitionService({ enabled = false, serviceUrl = '', timeoutMs = 15000 } = {}, { fetchImpl = fetch } = {}) {
  return {
    async predict(image, contentType) {
      if (!enabled || !serviceUrl) {
        throw new AppError(503, 'AI_UNAVAILABLE', 'Plant recognition is not configured');
      }
      if (!Buffer.isBuffer(image) || image.length === 0 || !imageTypes.has(contentType)) {
        throw new AppError(400, 'INVALID_IMAGE', 'A JPEG, PNG, or WebP image is required');
      }
      const form = new FormData();
      form.append('file', new Blob([image], { type: contentType }), `capture.${contentType.split('/')[1]}`);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetchImpl(`${serviceUrl}/predict`, {
          method: 'POST', body: form, signal: controller.signal,
        });
      } catch {
        throw new AppError(502, 'AI_SERVICE_UNAVAILABLE', 'Plant recognition service is unavailable');
      } finally {
        clearTimeout(timer);
      }
      let body;
      try { body = await response.json(); } catch { body = null; }
      if (!response.ok) {
        throw new AppError(502, 'AI_SERVICE_ERROR', 'Plant recognition service rejected the image');
      }
      const prediction = validatePrediction(body);
      if (!prediction) {
        throw new AppError(502, 'AI_INVALID_RESPONSE', 'Plant recognition service returned an invalid response');
      }
      return prediction;
    },
  };
}

module.exports = { createRecognitionService, validatePrediction };
