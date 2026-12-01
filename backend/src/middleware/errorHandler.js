const { AppError } = require('../utils/appError');

function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof AppError || (error.status && error.code)) {
    return res.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
  }
  // Never echo request bodies, arbitrary error messages, credentials, or stacks.
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Internal server error';
  if (error.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body must be valid JSON';
  } else if (error.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body exceeds the size limit';
  } else if (error.status === 415) {
    status = 415;
    code = 'UNSUPPORTED_MEDIA_TYPE';
    message = 'Unsupported request encoding';
  }
  return res.status(status).json({ error: { code, message } });
}

module.exports = { errorHandler };
