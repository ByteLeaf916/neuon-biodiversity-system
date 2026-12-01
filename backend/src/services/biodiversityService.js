const crypto = require('node:crypto');
const { Op } = require('sequelize');
const { AppError } = require('../utils/appError');
const { CONSERVATION_STATUSES } = require('../models');

const INITIAL_SPECIES = [
  {
    id: 1,
    plantCode: 'PL-NIAH-001',
    commonName: 'Corpse Flower',
    scientificName: 'Rafflesia arnoldii',
    family: 'Rafflesiaceae',
    conservationStatus: 'Critically Endangered',
    description: 'Famous for producing the largest individual flower on Earth, emitting a strong odor of decaying flesh.',
    ecologicalInfo: 'Holoparasitic plant endemic to rainforests of Borneo.',
    culturalSignificance: 'Flagship protected species of Sarawak.',
    imageUrl: 'https://images.unsplash.com/photo-1596726694857-41a4a4d2572b?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 2,
    plantCode: 'PL-NIAH-002',
    commonName: 'Engkabang Jantong',
    scientificName: 'Shorea macrophylla',
    family: 'Dipterocarpaceae',
    conservationStatus: 'Vulnerable',
    description: 'Endemic to Borneo, valued for its oil-rich illipe nuts and critical canopy contributions in peat swamp forests.',
    ecologicalInfo: 'Riparian canopy tree species.',
    culturalSignificance: 'Traditional source of illipe nut oil.',
    imageUrl: 'https://images.unsplash.com/photo-1502082553048-f009c37129b9?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 3,
    plantCode: 'PL-NIAH-003',
    commonName: 'Fanged Pitcher Plant',
    scientificName: 'Nepenthes bicalcarata',
    family: 'Nepenthaceae',
    conservationStatus: 'Vulnerable',
    description: 'Distinctive carnivorous pitcher plant characterized by two thorn-like projections beneath the peristome lid.',
    ecologicalInfo: 'Peat swamp forest carnivorous plant.',
    culturalSignificance: 'Unique mutualistic species in Niah National Park.',
    imageUrl: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=600&q=80',
  },
];

function formatSpeciesDto(item) {
  const plain = typeof item.get === 'function' ? item.get({ plain: true }) : item;
  return {
    id: plain.id,
    plantCode: plain.plantCode,
    commonName: plain.commonName,
    scientificName: plain.scientificName,
    family: plain.family,
    conservationStatus: plain.conservationStatus,
    status: plain.conservationStatus,
    description: plain.description || '',
    ecologicalInfo: plain.ecologicalInfo || null,
    culturalSignificance: plain.culturalSignificance || null,
    imageUrl: plain.imageUrl || null,
  };
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Mitigate CSV formula injection in spreadsheet software
  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function createBiodiversityService({ models } = {}) {
  // In-memory store used when DB_ENABLED=false or in unit tests without MySQL
  const memorySpecies = INITIAL_SPECIES.map((s) => ({ ...s }));
  const memoryRecords = [];
  const memoryTaggedPlants = [];
  const memoryReviews = [];
  let nextSpeciesId = memorySpecies.length + 1;
  let nextRecordId = 1;
  let nextReviewId = 1;

  async function listSpecies({ search = '', status = '', family = '' } = {}) {
    if (status && status !== 'All' && !CONSERVATION_STATUSES.includes(status)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `status filter must be one of: ${CONSERVATION_STATUSES.join(', ')}`
      );
    }

    const q = String(search || '').trim().toLowerCase();
    const fam = String(family || '').trim().toLowerCase();

    if (models?.Species) {
      const where = {};
      if (status && status !== 'All') where.conservationStatus = status;
      if (fam) where.family = fam;
      if (q) {
        where[Op.or] = [
          { plantCode: { [Op.like]: `%${q}%` } },
          { commonName: { [Op.like]: `%${q}%` } },
          { scientificName: { [Op.like]: `%${q}%` } },
          { family: { [Op.like]: `%${q}%` } },
        ];
      }
      const rows = await models.Species.findAll({ where, order: [['id', 'ASC']] });
      return rows.map(formatSpeciesDto);
    }

    return memorySpecies
      .filter((item) => {
        const matchesStatus = !status || status === 'All' || item.conservationStatus === status;
        const matchesFamily = !fam || item.family.toLowerCase() === fam;
        const matchesSearch = !q || [
          item.plantCode,
          item.commonName,
          item.scientificName,
          item.family,
        ].some((field) => field.toLowerCase().includes(q));
        return matchesStatus && matchesFamily && matchesSearch;
      })
      .map(formatSpeciesDto);
  }

  async function getSpeciesById(id) {
    if (models?.Species) {
      const found = await models.Species.findByPk(id);
      if (!found) throw new AppError(404, 'NOT_FOUND', 'Species not found');
      return formatSpeciesDto(found);
    }
    const found = memorySpecies.find((item) => item.id === id);
    if (!found) throw new AppError(404, 'NOT_FOUND', 'Species not found');
    return formatSpeciesDto(found);
  }

  async function createSpecies(payload) {
    if (models?.Species) {
      const existing = await models.Species.findOne({
        where: {
          [Op.or]: [
            { plantCode: payload.plantCode },
            { scientificName: payload.scientificName },
          ],
        },
      });
      if (existing) {
        throw new AppError(409, 'DUPLICATE_SPECIES', 'Species code or scientific name already exists');
      }
      const created = await models.Species.create(payload);
      return formatSpeciesDto(created);
    }

    const duplicate = memorySpecies.some(
      (s) =>
        s.plantCode.toLowerCase() === payload.plantCode.toLowerCase() ||
        s.scientificName.toLowerCase() === payload.scientificName.toLowerCase()
    );
    if (duplicate) {
      throw new AppError(409, 'DUPLICATE_SPECIES', 'Species code or scientific name already exists');
    }
    const created = {
      id: nextSpeciesId++,
      ...payload,
    };
    memorySpecies.push(created);
    return formatSpeciesDto(created);
  }

  async function updateSpecies(id, payload) {
    if (models?.Species) {
      const species = await models.Species.findByPk(id);
      if (!species) throw new AppError(404, 'NOT_FOUND', 'Species not found');
      await species.update(payload);
      return formatSpeciesDto(species);
    }

    const index = memorySpecies.findIndex((item) => item.id === id);
    if (index === -1) throw new AppError(404, 'NOT_FOUND', 'Species not found');

    if (payload.plantCode || payload.scientificName) {
      const duplicate = memorySpecies.some(
        (s) =>
          s.id !== id &&
          ((payload.plantCode && s.plantCode.toLowerCase() === payload.plantCode.toLowerCase()) ||
            (payload.scientificName && s.scientificName.toLowerCase() === payload.scientificName.toLowerCase()))
      );
      if (duplicate) {
        throw new AppError(409, 'DUPLICATE_SPECIES', 'Species code or scientific name already exists');
      }
    }

    memorySpecies[index] = { ...memorySpecies[index], ...payload };
    return formatSpeciesDto(memorySpecies[index]);
  }

  async function deleteSpecies(id) {
    if (models?.Species) {
      const deletedCount = await models.Species.destroy({ where: { id } });
      if (!deletedCount) throw new AppError(404, 'NOT_FOUND', 'Species not found');
      return;
    }
    const index = memorySpecies.findIndex((item) => item.id === id);
    if (index === -1) throw new AppError(404, 'NOT_FOUND', 'Species not found');
    memorySpecies.splice(index, 1);
  }

  async function createPlantRecord(payload) {
    const clientUuid = payload.clientUuid || crypto.randomUUID();
    const qrCodePayload = `neuon:record:${clientUuid}`;
    const photoUrls = payload.photoUrls || (payload.photoUrl ? [payload.photoUrl] : []);
    let taggedPlant;
    if (payload.taggedPlantUuid) {
      taggedPlant = models?.TaggedPlant
        ? await models.TaggedPlant.findOne({ where: { uuid: payload.taggedPlantUuid, status: 'active' } })
        : memoryTaggedPlants.find((item) => item.uuid === payload.taggedPlantUuid && item.status === 'active');
      if (!taggedPlant) throw new AppError(404, 'NOT_FOUND', 'Tagged plant not found');
      payload.speciesId = taggedPlant.speciesId;
    }

    if (payload.speciesId) {
      await getSpeciesById(payload.speciesId);
    }
    const recordPayload = { ...payload };
    delete recordPayload.taggedPlantUuid;

    if (models?.PlantRecord) {
      const existing = await models.PlantRecord.findOne({ where: { clientUuid } });
      if (existing) {
        throw new AppError(409, 'DUPLICATE_RECORD', 'A plant record with this clientUuid already exists');
      }
      const created = await models.PlantRecord.create({
        ...recordPayload,
        taggedPlantId: taggedPlant?.id || null,
        photoUrl: photoUrls[0] || null,
        photoUrls,
        clientUuid,
        qrCodePayload,
        status: 'pending',
      });
      return created.get({ plain: true });
    }

    if (memoryRecords.some((r) => r.clientUuid === clientUuid)) {
      throw new AppError(409, 'DUPLICATE_RECORD', 'A plant record with this clientUuid already exists');
    }

    const record = {
      id: nextRecordId++,
      clientUuid,
      speciesId: payload.speciesId ?? null,
      taggedPlantId: taggedPlant?.id || null,
      submittedById: payload.submittedById,
      botanistName: payload.botanistName || 'Field Botanist',
      scientificNameGuess: payload.scientificNameGuess || null,
      locationZone: payload.locationZone || 'Zone A',
      latitude: Number(payload.latitude),
      longitude: Number(payload.longitude),
      heightCm: payload.heightCm ?? null,
      morphologyNotes: payload.morphologyNotes || null,
      photoUrl: photoUrls[0] || null,
      photoUrls,
      qrCodePayload,
      status: 'pending',
      observedAt: new Date().toISOString(),
    };
    memoryRecords.push(record);
    return { ...record };
  }

  async function listPlantRecords({ status, submittedById } = {}) {
    if (models?.PlantRecord) {
      const where = {};
      if (status) where.status = status;
      if (submittedById) where.submittedById = submittedById;
      const rows = await models.PlantRecord.findAll({
        where,
        include: [
          { model: models.Species, as: 'species', required: false },
          { model: models.Review, as: 'reviews', required: false },
          ...(models.TaggedPlant ? [{ model: models.TaggedPlant, as: 'taggedPlant', required: false }] : []),
        ],
        order: [['id', 'DESC']],
      });
      return rows.map((r) => r.get({ plain: true }));
    }

    return memoryRecords
      .filter((r) => (!status || r.status === status)
        && (!submittedById || r.submittedById === submittedById))
      .map((r) => ({
        ...r,
        species: memorySpecies.find((s) => s.id === r.speciesId) || null,
        reviews: memoryReviews.filter((rev) => rev.plantRecordId === r.id),
      }));
  }

  async function getPlantRecordById(id, { submittedById } = {}) {
    if (models?.PlantRecord) {
      const record = await models.PlantRecord.findByPk(id, {
        include: [
          { model: models.Species, as: 'species', required: false },
          { model: models.Review, as: 'reviews', required: false },
          ...(models.TaggedPlant ? [{ model: models.TaggedPlant, as: 'taggedPlant', required: false }] : []),
        ],
      });
      if (!record) throw new AppError(404, 'NOT_FOUND', 'Plant record not found');
      if (submittedById && record.submittedById !== submittedById) {
        throw new AppError(404, 'NOT_FOUND', 'Plant record not found');
      }
      return record.get({ plain: true });
    }

    const record = memoryRecords.find((r) => r.id === id);
    if (!record) throw new AppError(404, 'NOT_FOUND', 'Plant record not found');
    if (submittedById && record.submittedById !== submittedById) {
      throw new AppError(404, 'NOT_FOUND', 'Plant record not found');
    }
    return {
      ...record,
      species: memorySpecies.find((s) => s.id === record.speciesId) || null,
      reviews: memoryReviews.filter((rev) => rev.plantRecordId === record.id),
    };
  }

  async function reviewPlantRecord(id, reviewPayload) {
    if (reviewPayload.speciesId) {
      await getSpeciesById(reviewPayload.speciesId);
    }

    if (models?.PlantRecord && models?.Review) {
      const record = await models.PlantRecord.findByPk(id);
      if (!record) throw new AppError(404, 'NOT_FOUND', 'Plant record not found');

      await record.update({
        status: reviewPayload.decision,
        ...(reviewPayload.speciesId ? { speciesId: reviewPayload.speciesId } : {}),
      });

      let taggedPlant = record.taggedPlantId && models.TaggedPlant
        ? await models.TaggedPlant.findByPk(record.taggedPlantId)
        : null;
      if (reviewPayload.decision === 'approved' && record.speciesId && !taggedPlant && models.TaggedPlant) {
        taggedPlant = await models.TaggedPlant.create({
          uuid: crypto.randomUUID(),
          tagCode: `NIAH-PLANT-${String(record.id).padStart(4, '0')}`,
          speciesId: record.speciesId,
          initialRecordId: record.id,
          status: 'active',
        });
        await record.update({
          taggedPlantId: taggedPlant.id,
          qrCodePayload: `neuon:plant:${taggedPlant.uuid}`,
        });
      }

      const review = await models.Review.create({
        plantRecordId: record.id,
        reviewerId: reviewPayload.reviewerId,
        reviewerName: reviewPayload.reviewerName,
        decision: reviewPayload.decision,
        comments: reviewPayload.comments,
      });

      return {
        record: record.get({ plain: true }),
        review: review.get({ plain: true }),
        taggedPlant: taggedPlant?.get({ plain: true }) || null,
      };
    }

    const record = memoryRecords.find((r) => r.id === id);
    if (!record) throw new AppError(404, 'NOT_FOUND', 'Plant record not found');

    record.status = reviewPayload.decision;
    if (reviewPayload.speciesId) {
      record.speciesId = reviewPayload.speciesId;
    }

    const review = {
      id: nextReviewId++,
      plantRecordId: record.id,
      reviewerName: reviewPayload.reviewerName,
      reviewerId: reviewPayload.reviewerId,
      decision: reviewPayload.decision,
      comments: reviewPayload.comments,
      reviewedAt: new Date().toISOString(),
    };
    memoryReviews.push(review);

    let taggedPlant = memoryTaggedPlants.find((item) => item.id === record.taggedPlantId) || null;
    if (reviewPayload.decision === 'approved' && record.speciesId && !taggedPlant) {
      taggedPlant = {
        id: memoryTaggedPlants.length + 1,
        uuid: crypto.randomUUID(),
        tagCode: `NIAH-PLANT-${String(record.id).padStart(4, '0')}`,
        speciesId: record.speciesId,
        initialRecordId: record.id,
        status: 'active',
      };
      memoryTaggedPlants.push(taggedPlant);
      record.taggedPlantId = taggedPlant.id;
      record.qrCodePayload = `neuon:plant:${taggedPlant.uuid}`;
    }

    return { record: { ...record }, review, taggedPlant };
  }

  async function getTaggedPlantByUuid(uuid) {
    if (models?.TaggedPlant) {
      const taggedPlant = await models.TaggedPlant.findOne({
        where: { uuid, status: 'active' },
        include: [
          { model: models.Species, as: 'species', required: true },
          {
            model: models.PlantRecord,
            as: 'observations',
            required: false,
            where: { status: 'approved' },
            include: [{ model: models.Review, as: 'reviews', required: false }],
          },
        ],
        order: [[{ model: models.PlantRecord, as: 'observations' }, 'observedAt', 'DESC']],
      });
      if (!taggedPlant) throw new AppError(404, 'NOT_FOUND', 'Tagged plant not found');
      const plain = taggedPlant.get({ plain: true });
      return { ...plain, qrCodePayload: `neuon:plant:${plain.uuid}` };
    }
    const taggedPlant = memoryTaggedPlants.find((item) => item.uuid === uuid && item.status === 'active');
    if (!taggedPlant) throw new AppError(404, 'NOT_FOUND', 'Tagged plant not found');
    return {
      ...taggedPlant,
      qrCodePayload: `neuon:plant:${taggedPlant.uuid}`,
      species: memorySpecies.find((item) => item.id === taggedPlant.speciesId),
      observations: memoryRecords.filter((item) => item.taggedPlantId === taggedPlant.id && item.status === 'approved'),
    };
  }

  async function listTaggedPlants({ speciesId } = {}) {
    if (models?.TaggedPlant) {
      const rows = await models.TaggedPlant.findAll({
        where: speciesId ? { speciesId } : {},
        include: [
          { model: models.Species, as: 'species', required: true },
          { model: models.PlantRecord, as: 'observations', required: false, where: { status: 'approved' } },
        ],
        order: [['tagCode', 'ASC']],
      });
      return rows.map((row) => {
        const plain = row.get({ plain: true });
        const observations = [...plain.observations].sort(
          (a, b) => new Date(b.observedAt) - new Date(a.observedAt),
        );
        const recordedLocations = [...new Set(observations.map((item) => item.locationZone).filter(Boolean))];
        const registeredLocation = [...observations].reverse().find((item) => item.locationZone)?.locationZone || null;
        return {
          id: plain.id,
          uuid: plain.uuid,
          tagCode: plain.tagCode,
          status: plain.status,
          qrCodePayload: `neuon:plant:${plain.uuid}`,
          species: formatSpeciesDto(plain.species),
          observationCount: observations.length,
          latestObservation: observations[0] || null,
          registeredLocation,
          hasLocationConflict: recordedLocations.some((location) => location !== registeredLocation),
        };
      });
    }
    return memoryTaggedPlants
      .filter((item) => !speciesId || item.speciesId === speciesId)
      .map((item) => {
        const observations = memoryRecords.filter((record) => record.taggedPlantId === item.id && record.status === 'approved')
          .sort((a, b) => new Date(b.observedAt) - new Date(a.observedAt));
        const recordedLocations = [...new Set(observations.map((record) => record.locationZone).filter(Boolean))];
        const registeredLocation = [...observations].reverse().find((record) => record.locationZone)?.locationZone || null;
        return {
          ...item,
          qrCodePayload: `neuon:plant:${item.uuid}`,
          species: formatSpeciesDto(memorySpecies.find((species) => species.id === item.speciesId)),
          observationCount: observations.length,
          latestObservation: observations[0] || null,
          registeredLocation,
          hasLocationConflict: recordedLocations.some((location) => location !== registeredLocation),
        };
      });
  }

  async function exportBiodiversityCsv({ status } = {}) {
    const records = await listPlantRecords({ status });
    const headers = [
      'RecordID',
      'ClientUUID',
      'Status',
      'PlantCode',
      'CommonName',
      'ScientificName',
      'ConservationStatus',
      'BotanistName',
      'LocationZone',
      'HeightCm',
      'ObservedAt',
      'LatestReviewDecision',
      'LatestReviewer',
    ];

    const lines = [headers.join(',')];
    for (const rec of records) {
      const species = rec.species || {};
      const latestReview = Array.isArray(rec.reviews) && rec.reviews.length > 0
        ? rec.reviews[rec.reviews.length - 1]
        : {};
      const row = [
        rec.id,
        rec.clientUuid,
        rec.status,
        species.plantCode || 'UNASSIGNED',
        species.commonName || 'Unidentified',
        species.scientificName || rec.scientificNameGuess || 'Unknown',
        species.conservationStatus || 'Unknown',
        rec.botanistName,
        rec.locationZone,
        rec.heightCm ?? '',
        rec.observedAt,
        latestReview.decision || '',
        latestReview.reviewerName || '',
      ].map(escapeCsvCell);
      lines.push(row.join(','));
    }

    return `${lines.join('\r\n')}\r\n`;
  }

  return {
    listSpecies,
    getSpeciesById,
    createSpecies,
    updateSpecies,
    deleteSpecies,
    createPlantRecord,
    listPlantRecords,
    getPlantRecordById,
    reviewPlantRecord,
    getTaggedPlantByUuid,
    listTaggedPlants,
    exportBiodiversityCsv,
  };
}

module.exports = { createBiodiversityService, escapeCsvCell };
