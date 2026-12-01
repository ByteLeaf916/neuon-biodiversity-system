const {
  validatePositiveId,
  validatePlantRecordPayload,
  validateReviewPayload,
  validateRecordStatusFilter,
} = require('../validators/coreValidators');

function createPlantRecordController(service) {
  return {
    async list(req, res, next) {
      try {
        const status = validateRecordStatusFilter(req.query.status);
        const submittedById = req.authUser.role.key === 'botanist' ? req.authUser.id : undefined;
        const records = await service.listPlantRecords({ status, submittedById });
        res.status(200).json({ data: records });
      } catch (error) {
        next(error);
      }
    },

    async getById(req, res, next) {
      try {
        const id = validatePositiveId(req.params.id);
        const submittedById = req.authUser.role.key === 'botanist' ? req.authUser.id : undefined;
        const record = await service.getPlantRecordById(id, { submittedById });
        res.status(200).json({ data: record });
      } catch (error) {
        next(error);
      }
    },

    async create(req, res, next) {
      try {
        const payload = {
          ...validatePlantRecordPayload(req.body),
          submittedById: req.authUser.id,
          botanistName: req.authUser.displayName,
        };
        const created = await service.createPlantRecord(payload);
        res.status(201).json({ data: created });
      } catch (error) {
        next(error);
      }
    },

    async review(req, res, next) {
      try {
        const id = validatePositiveId(req.params.id);
        const payload = {
          ...validateReviewPayload(req.body),
          reviewerId: req.authUser.id,
          reviewerName: req.authUser.displayName,
        };
        const result = await service.reviewPlantRecord(id, payload);
        res.status(200).json({ data: result });
      } catch (error) {
        next(error);
      }
    },

    async approve(req, res, next) {
      try {
        const id = validatePositiveId(req.params.id);
        const payload = {
          ...validateReviewPayload(req.body, 'approved'),
          reviewerId: req.authUser.id,
          reviewerName: req.authUser.displayName,
        };
        const result = await service.reviewPlantRecord(id, payload);
        res.status(200).json({ data: result });
      } catch (error) {
        next(error);
      }
    },

    async reject(req, res, next) {
      try {
        const id = validatePositiveId(req.params.id);
        const payload = {
          ...validateReviewPayload(req.body, 'rejected'),
          reviewerId: req.authUser.id,
          reviewerName: req.authUser.displayName,
        };
        const result = await service.reviewPlantRecord(id, payload);
        res.status(200).json({ data: result });
      } catch (error) {
        next(error);
      }
    },

    async exportCsv(req, res, next) {
      try {
        const status = validateRecordStatusFilter(req.query.status);
        const csv = await service.exportBiodiversityCsv({ status });
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="biodiversity-report.csv"');
        res.status(200).send(csv);
      } catch (error) {
        next(error);
      }
    },
  };
}

module.exports = { createPlantRecordController };
