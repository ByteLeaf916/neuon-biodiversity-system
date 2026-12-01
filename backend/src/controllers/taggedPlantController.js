const { AppError } = require('../utils/appError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createTaggedPlantController(service) {
  return {
    async list(req, res, next) {
      try {
        const speciesId = req.query.speciesId === undefined
          ? undefined
          : Number(req.query.speciesId);
        if (speciesId !== undefined && (!Number.isInteger(speciesId) || speciesId < 1)) {
          throw new AppError(400, 'VALIDATION_ERROR', 'speciesId must be a positive integer');
        }
        const taggedPlants = await service.listTaggedPlants({ speciesId });
        res.status(200).json({ data: taggedPlants });
      } catch (error) { next(error); }
    },
    async getByUuid(req, res, next) {
      try {
        const uuid = String(req.params.uuid || '').trim();
        if (!UUID_REGEX.test(uuid)) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Tagged plant identifier is invalid');
        }
        const taggedPlant = await service.getTaggedPlantByUuid(uuid);
        res.status(200).json({ data: taggedPlant });
      } catch (error) { next(error); }
    },
  };
}

module.exports = { createTaggedPlantController };
