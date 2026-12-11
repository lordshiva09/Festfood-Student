function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, _next) {
  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Uploaded photo exceeds the 10 MB limit.' });
    }
    return res.status(400).json({ error: err.message || 'File upload failed.' });
  }

  if (err.statusCode) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err.code === '23505') {
    return res.status(409).json({ error: 'A record with those unique details already exists.' });
  }

  console.error('[Error]', err);
  res.status(500).json({ error: 'Internal server error. Please try again.' });
}

class AppError extends Error {
  constructor(message, statusCode = 400, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

module.exports = {
  notFoundHandler,
  errorHandler,
  AppError,
};
