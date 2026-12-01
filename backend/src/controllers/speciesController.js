const {
  validatePositiveId,
  validateSpeciesPayload,
} = require('../validators/coreValidators');

function createSpeciesController(service) {
  return {
    async list(req, res, next) {
      try {
        const items = await service.listSpecies({
          search: req.query.search,
          status: req.query.status,
          family: req.query.family,
        });
        res.status(200).json({ data: items });
      } catch (error) {
        next(error);
      }
    },

    async getById(req, res, next) {
      try {
        const id = validatePositiveId(req.params.id);
        const item = await service.getSpeciesById(id);
        res.status(200).json({ data: item });
      } catch (error) {
        next(error);
      }
    },

    async create(req, res, next) {
      try {
        const payload = validateSpeciesPayload(req.body, { partial: false });
        const created = await service.createSpecies(payload);
        res.status(201).json({ data: created });
      } catch (error) {
        next(error);
      }
    },

    async update(req, res, next) {
      try {
        const id = validatePositiveId(req.params.id);
        const payload = validateSpeciesPayload(req.body, { partial: true });
        const updated = await service.updateSpecies(id, payload);
        res.status(200).json({ data: updated });
      } catch (error) {
        next(error);
      }
    },

    async remove(req, res, next) {
      try {
        const id = validatePositiveId(req.params.id);
        await service.deleteSpecies(id);
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    },
  };
}

module.exports = { createSpeciesController };
