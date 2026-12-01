const { listTelemetryReadings } = require('../services/telemetryQueryService');

function createTelemetryController({ TelemetryReading }) {
  return {
    async list(req, res, next) {
      try {
        const readings = await listTelemetryReadings({ TelemetryReading }, req.query);
        return res.json({ data: readings });
      } catch (error) {
        return next(error);
      }
    },
  };
}

module.exports = { createTelemetryController };
