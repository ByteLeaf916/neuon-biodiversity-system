const { UniqueConstraintError } = require('sequelize');
const { AppError } = require('../utils/appError');
const { validateCameraAlert } = require('../validators/cameraAlert');

const replayFields = [
  'schemaVersion', 'event', 'model', 'personCount', 'toolCount', 'animalCount', 'confidence', 'nodeEvent',
];

function sameAlert(row, alert) {
  return replayFields.every((field) => row[field] === alert[field])
    && JSON.stringify(row.labels) === JSON.stringify(alert.labels);
}

function createCameraAlertService({ Device, CameraAlert }, { logger = console, now = () => new Date() } = {}) {
  return async function ingestCameraAlert(envelope) {
    const alert = validateCameraAlert(envelope);
    if (!alert) {
      logger.warn('Camera alert rejected: invalid payload or device ID');
      return { status: 'rejected', code: 'INVALID_CAMERA_ALERT' };
    }
    const device = await Device.findByPk(alert.deviceId);
    if (!device || !device.enabled) {
      logger.warn('Camera alert rejected: device is unknown or disabled');
      return { status: 'rejected', code: 'DEVICE_UNAVAILABLE' };
    }
    const where = { deviceId: alert.deviceId, messageId: alert.messageId };
    const resolveReplay = (row) => {
      if (sameAlert(row, alert)) return { status: 'duplicate' };
      logger.warn('Camera alert rejected: message UUID conflicts with a stored alert');
      return { status: 'rejected', code: 'MESSAGE_CONFLICT' };
    };
    const existing = await CameraAlert.findOne({ where });
    if (existing) return resolveReplay(existing);
    try {
      await CameraAlert.create({ ...alert, receivedAt: now() });
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error;
      const winner = await CameraAlert.findOne({ where });
      if (!winner) throw error;
      return resolveReplay(winner);
    }
    logger.info('Camera alert persisted to MySQL');
    return { status: 'persisted' };
  };
}

const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

function parseCameraAlertQuery(query = {}) {
  const limitText = query.limit === undefined ? '50' : String(query.limit);
  if (!/^[1-9]\d*$/.test(limitText) || Number(limitText) > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'limit must be an integer between 1 and 100');
  }
  const deviceId = query.deviceId === undefined ? undefined : String(query.deviceId).trim();
  if (deviceId !== undefined && !DEVICE_ID_PATTERN.test(deviceId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'deviceId is invalid');
  }
  return { limit: Number(limitText), deviceId };
}

function serializeCameraAlert(row) {
  const value = typeof row.get === 'function' ? row.get({ plain: true }) : row;
  return {
    id: value.id,
    deviceId: value.deviceId,
    messageId: value.messageId,
    event: value.event,
    model: value.model,
    personCount: value.personCount,
    toolCount: value.toolCount,
    animalCount: value.animalCount,
    confidence: value.confidence,
    labels: value.labels,
    nodeEvent: value.nodeEvent,
    receivedAt: value.receivedAt,
  };
}

async function listCameraAlerts({ CameraAlert }, query) {
  const { limit, deviceId } = parseCameraAlertQuery(query);
  const rows = await CameraAlert.findAll({
    where: deviceId ? { deviceId } : {},
    order: [['receivedAt', 'DESC'], ['id', 'DESC']],
    limit,
  });
  return rows.map(serializeCameraAlert);
}

module.exports = {
  createCameraAlertService, listCameraAlerts, parseCameraAlertQuery, serializeCameraAlert, sameAlert,
};
