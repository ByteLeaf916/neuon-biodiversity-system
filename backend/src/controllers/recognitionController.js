function createRecognitionController(service) {
  return {
    async predict(req, res, next) {
      try {
        const contentType = String(req.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
        const data = await service.predict(req.body, contentType);
        return res.json({ data });
      } catch (error) { return next(error); }
    },
  };
}

module.exports = { createRecognitionController };
