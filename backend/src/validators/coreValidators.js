const { AppError } = require('../utils/appError');
const { CONSERVATION_STATUSES, RECORD_STATUSES, REVIEW_DECISIONS } = require('../models');

const PLANT_CODE_REGEX = /^[A-Za-z0-9-]{1,40}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INTERNAL_IMAGE_REGEX = /^\/api\/uploads\/images\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/;
const UUID_VALUE_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validatePositiveId(rawId, fieldName = 'id') {
  const parsed = Number(rawId);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must be a positive integer`);
  }
  return parsed;
}

function validateSpeciesPayload(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const result = {};

  if (!partial || body.plantCode !== undefined) {
    const plantCode = typeof body.plantCode === 'string' ? body.plantCode.trim() : '';
    if (!PLANT_CODE_REGEX.test(plantCode)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'plantCode is required and must use 1-40 letters, numbers, or hyphens'
      );
    }
    result.plantCode = plantCode;
  }

  if (!partial || body.commonName !== undefined) {
    const commonName = typeof body.commonName === 'string' ? body.commonName.trim() : '';
    if (!commonName || commonName.length > 120) {
      throw new AppError(400, 'VALIDATION_ERROR', 'commonName is required (max 120 chars)');
    }
    result.commonName = commonName;
  }

  if (!partial || body.scientificName !== undefined) {
    const scientificName = typeof body.scientificName === 'string' ? body.scientificName.trim() : '';
    if (!scientificName || scientificName.length > 160) {
      throw new AppError(400, 'VALIDATION_ERROR', 'scientificName is required (max 160 chars)');
    }
    result.scientificName = scientificName;
  }

  if (!partial || body.family !== undefined) {
    const family = typeof body.family === 'string' && body.family.trim()
      ? body.family.trim()
      : 'Unclassified';
    if (family.length > 120) {
      throw new AppError(400, 'VALIDATION_ERROR', 'family must not exceed 120 chars');
    }
    result.family = family;
  }

  const rawStatus = body.conservationStatus ?? body.status;
  if (!partial || rawStatus !== undefined) {
    const status = rawStatus || 'Vulnerable';
    if (!CONSERVATION_STATUSES.includes(status)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `conservationStatus must be one of: ${CONSERVATION_STATUSES.join(', ')}`
      );
    }
    result.conservationStatus = status;
  }

  if (body.description !== undefined || !partial) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length > 2000) {
      throw new AppError(400, 'VALIDATION_ERROR', 'description must not exceed 2000 chars');
    }
    result.description = description;
  }

  if (body.ecologicalInfo !== undefined) {
    result.ecologicalInfo = body.ecologicalInfo ? String(body.ecologicalInfo).trim() : null;
  }

  if (body.culturalSignificance !== undefined) {
    result.culturalSignificance = body.culturalSignificance
      ? String(body.culturalSignificance).trim()
      : null;
  }

  if (body.imageUrl !== undefined) {
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    if (imageUrl !== '' && !imageUrl.startsWith('https://') && !INTERNAL_IMAGE_REGEX.test(imageUrl)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'imageUrl must be an https:// URL or an uploaded image path');
    }
    result.imageUrl = imageUrl || null;
  }

  return result;
}

function validatePlantRecordPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new AppError(400, 'VALIDATION_ERROR', 'latitude must be a valid number between -90 and 90');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new AppError(400, 'VALIDATION_ERROR', 'longitude must be a valid number between -180 and 180');
  }

  const result = { latitude, longitude };

  if (body.taggedPlantUuid !== undefined) {
    const taggedPlantUuid = String(body.taggedPlantUuid).trim();
    if (!UUID_VALUE_REGEX.test(taggedPlantUuid)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'taggedPlantUuid must be a valid UUID');
    }
    result.taggedPlantUuid = taggedPlantUuid;
  }

  if (body.clientUuid !== undefined) {
    const uuid = String(body.clientUuid).trim();
    if (!UUID_REGEX.test(uuid)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'clientUuid must be a valid UUID');
    }
    result.clientUuid = uuid.toLowerCase();
  }

  if (body.speciesId !== undefined && body.speciesId !== null) {
    result.speciesId = validatePositiveId(body.speciesId, 'speciesId');
  }

  if (body.botanistName !== undefined) {
    const name = String(body.botanistName).trim();
    if (!name || name.length > 120) {
      throw new AppError(400, 'VALIDATION_ERROR', 'botanistName must be 1-120 characters');
    }
    result.botanistName = name;
  }

  if (body.scientificNameGuess !== undefined) {
    result.scientificNameGuess = body.scientificNameGuess
      ? String(body.scientificNameGuess).trim().slice(0, 160)
      : null;
  }

  if (body.locationZone !== undefined) {
    const zone = String(body.locationZone).trim();
    if (!zone || zone.length > 120) {
      throw new AppError(400, 'VALIDATION_ERROR', 'locationZone must be 1-120 characters');
    }
    result.locationZone = zone;
  }

  if (body.heightCm !== undefined && body.heightCm !== null) {
    const heightCm = Number(body.heightCm);
    if (!Number.isFinite(heightCm) || heightCm < 0 || heightCm > 15000) {
      throw new AppError(400, 'VALIDATION_ERROR', 'heightCm must be a number between 0 and 15000');
    }
    result.heightCm = heightCm;
  }

  if (body.morphologyNotes !== undefined) {
    result.morphologyNotes = body.morphologyNotes
      ? String(body.morphologyNotes).trim().slice(0, 2000)
      : null;
  }

  if (body.photoUrl !== undefined) {
    const photoUrl = typeof body.photoUrl === 'string' ? body.photoUrl.trim() : '';
    if (photoUrl !== '' && !photoUrl.startsWith('https://')
      && !/^\/api\/uploads\/images\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/.test(photoUrl)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'photoUrl must be an https:// URL or managed image path');
    }
    result.photoUrl = photoUrl || null;
  }

  if (body.photoUrls !== undefined) {
    if (!Array.isArray(body.photoUrls) || body.photoUrls.length > 5) {
      throw new AppError(400, 'VALIDATION_ERROR', 'photoUrls must contain at most 5 images');
    }
    result.photoUrls = body.photoUrls.map((value) => {
      const photoUrl = typeof value === 'string' ? value.trim() : '';
      if (!photoUrl || (!photoUrl.startsWith('https://')
        && !/^\/api\/uploads\/images\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/.test(photoUrl))) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Each photo URL must be an https:// URL or managed image path');
      }
      return photoUrl;
    });
    if (new Set(result.photoUrls).size !== result.photoUrls.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'photoUrls must not contain duplicates');
    }
    result.photoUrl = result.photoUrls[0] || result.photoUrl || null;
  }

  return result;
}

function validateReviewPayload(body, forcedDecision) {
  const payload = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const decision = forcedDecision || payload.decision;
  if (!REVIEW_DECISIONS.includes(decision)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'decision must be approved or rejected');
  }

  const reviewerName = payload.reviewerName
    ? String(payload.reviewerName).trim().slice(0, 120)
    : 'Conservation Officer';
  const comments = payload.comments ? String(payload.comments).trim().slice(0, 2000) : null;
  const result = { decision, reviewerName, comments };

  if (payload.speciesId !== undefined && payload.speciesId !== null) {
    result.speciesId = validatePositiveId(payload.speciesId, 'speciesId');
  }

  return result;
}

function validateRecordStatusFilter(status) {
  if (status === undefined || status === '' || status === 'All') return undefined;
  if (!RECORD_STATUSES.includes(status)) {
    throw new AppError(400, 'VALIDATION_ERROR', `status filter must be one of: ${RECORD_STATUSES.join(', ')}`);
  }
  return status;
}

module.exports = {
  validatePositiveId,
  validateSpeciesPayload,
  validatePlantRecordPayload,
  validateReviewPayload,
  validateRecordStatusFilter,
};
