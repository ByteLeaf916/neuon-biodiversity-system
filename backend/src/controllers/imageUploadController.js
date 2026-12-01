function createImageUploadController(service) {
  return {
    async create(req, res, next) {
      try {
        const contentType = req.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
        const filename = await service.save(req.body, contentType);
        res.status(201).json({ data: { photoUrl: `/api/uploads/images/${filename}` } });
      } catch (error) { next(error); }
    },
    async get(req, res, next) {
      try {
        const image = await service.load(req.params.filename);
        res.type(image.contentType).send(image.buffer);
      } catch (error) { next(error); }
    },
  };
}

module.exports = { createImageUploadController };
