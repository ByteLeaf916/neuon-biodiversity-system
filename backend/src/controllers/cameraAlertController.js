const { listCameraAlerts } = require('../services/cameraAlertService');

function createCameraAlertController({ CameraAlert }) {
  return {
    async list(req, res, next) {
      try {
        const alerts = await listCameraAlerts({ CameraAlert }, req.query);
        return res.json({ data: alerts });
      } catch (error) {
        return next(error);
      }
    },
  };
}

module.exports = { createCameraAlertController };
