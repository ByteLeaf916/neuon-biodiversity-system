const { Router, raw } = require('express');
const { rateLimit } = require('express-rate-limit');
const { health } = require('../controllers/healthController');
const { createAuthController } = require('../controllers/authController');
const { createAuthenticateBearer } = require('../middleware/authenticateBearer');
const { requireRole } = require('../middleware/requireRole');
const { createAdminUserController } = require('../controllers/adminUserController');
const { createBiodiversityService } = require('../services/biodiversityService');
const { createSpeciesController } = require('../controllers/speciesController');
const { createPlantRecordController } = require('../controllers/plantRecordController');
const { createTelemetryController } = require('../controllers/telemetryController');
const { createCameraAlertController } = require('../controllers/cameraAlertController');
const { createImageUploadController } = require('../controllers/imageUploadController');
const { createImageUploadService } = require('../services/imageUploadService');
const { createObjectStorage } = require('../services/objectStorage');
const { recordAuditEvent } = require('../services/auditLogService');
const { createMailService } = require('../services/mailService');
const { createRecognitionController } = require('../controllers/recognitionController');
const { createRecognitionService } = require('../services/recognitionService');
const { createTaggedPlantController } = require('../controllers/taggedPlantController');

function createRoutes({
  sequelize, User, Role, AuditLog, AuthToken, Species, TaggedPlant, PlantRecord, Review, TelemetryReading, CameraAlert, authConfig,
  mailService, mailConfig,
  biodiversityService, imageUploadService, recognitionService, aiConfig, imageStorageConfig,
} = {}) {
  const router = Router();
  const authController = createAuthController({
    User, Role, AuditLog, AuthToken, authConfig,
    mailService: mailService || createMailService(mailConfig || {}),
  });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts' } },
  });
  const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many password reset attempts' } },
  });
  router.get('/health', health);
  router.post('/login', loginLimiter, authController.login);
  router.post('/token/refresh', loginLimiter, authController.refresh);
  router.post('/password-reset/request', passwordResetLimiter, authController.requestPasswordReset);
  router.post('/password-reset/confirm', passwordResetLimiter, authController.resetPassword);
  if (!User || !Role || !authConfig) return router;

  const authenticate = createAuthenticateBearer({ User, Role, authConfig });
  const audit = { AuditLog, recordAuditEvent };
  const administrator = requireRole('administrator', audit);
  const manageSpecies = requireRole(['administrator', 'conservation_officer'], audit);
  const useFieldRecords = requireRole(['administrator', 'conservation_officer', 'botanist'], audit);
  const reviewRecords = requireRole(['administrator', 'conservation_officer'], audit);
  router.get('/me', authenticate, authController.currentUser);
  const uploads = createImageUploadController(
    imageUploadService || createImageUploadService(createObjectStorage(imageStorageConfig)),
  );
  router.post('/uploads/images', authenticate, useFieldRecords, raw({ type: () => true, limit: '5mb' }), uploads.create);
  router.get('/uploads/images/:filename', authenticate, useFieldRecords, uploads.get);
  const recognition = createRecognitionController(
    recognitionService || createRecognitionService(aiConfig || {}),
  );
  router.post('/recognition/predict', authenticate, useFieldRecords, raw({ type: () => true, limit: '10mb' }), recognition.predict);

  if (TelemetryReading) {
    const telemetry = createTelemetryController({ TelemetryReading });
    router.get('/telemetry', authenticate, reviewRecords, telemetry.list);
  }

  if (CameraAlert) {
    const cameraAlerts = createCameraAlertController({ CameraAlert });
    router.get('/camera-alerts', authenticate, reviewRecords, cameraAlerts.list);
  }

  if (sequelize && AuditLog) {
    const adminUsers = Router();
    const controller = createAdminUserController({ sequelize, User, Role, AuditLog });
    adminUsers.get('/', authenticate, administrator, controller.list);
    adminUsers.post('/', authenticate, administrator, controller.create);
    adminUsers.patch('/:userId', authenticate, administrator, controller.update);
    router.use('/admin/users', adminUsers);
  }

  const service = biodiversityService || (
    Species && PlantRecord && Review
      ? createBiodiversityService({ models: { Species, TaggedPlant, PlantRecord, Review } })
      : null
  );
  if (!service) return router;
  const species = createSpeciesController(service);
  const records = createPlantRecordController(service);
  const taggedPlants = createTaggedPlantController(service);
  router.get('/species', authenticate, species.list);
  router.get('/species/:id', authenticate, species.getById);
  router.post('/species', authenticate, manageSpecies, species.create);
  router.put('/species/:id', authenticate, manageSpecies, species.update);
  router.delete('/species/:id', authenticate, manageSpecies, species.remove);
  router.get('/plant-records', authenticate, useFieldRecords, records.list);
  router.get('/tagged-plants', authenticate, useFieldRecords, taggedPlants.list);
  router.get('/tagged-plants/:uuid', authenticate, useFieldRecords, taggedPlants.getByUuid);
  router.get('/plant-records/export/csv', authenticate, reviewRecords, records.exportCsv);
  router.get('/plant-records/:id', authenticate, useFieldRecords, records.getById);
  router.post('/plant-records', authenticate, useFieldRecords, records.create);
  router.post('/plant-records/:id/review', authenticate, reviewRecords, records.review);
  router.patch('/plant-records/:id/approve', authenticate, reviewRecords, records.approve);
  router.patch('/plant-records/:id/reject', authenticate, reviewRecords, records.reject);
  router.get('/reports/biodiversity.csv', authenticate, reviewRecords, records.exportCsv);
  return router;
}

module.exports = { createRoutes };
