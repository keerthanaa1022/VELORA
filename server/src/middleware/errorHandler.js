const { AppError } = require('../utils/errors');
const logger = require('../config/logger');
const env = require('../config/env');

function notFoundHandler(req, res, next) {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  // Prisma known request errors
  if (err && err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      error: {
        code: 'UNIQUE_CONSTRAINT_VIOLATION',
        message: 'A record with this unique value already exists.',
      },
    });
  }

  if (err && err.code === 'P2003') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'FOREIGN_KEY_VIOLATION',
        message: 'Referenced record does not exist.',
      },
    });
  }

  // PostgreSQL exclusion constraint (23P01) or check constraint (23514)
  if (
    err &&
    (err.code === '23P01' ||
      (err.message && (err.message.includes('23P01') || err.message.includes('booking_room_no_overlap'))))
  ) {
    return res.status(409).json({
      success: false,
      error: {
        code: 'ROOM_ALLOCATION_CONFLICT',
        message: 'Selected room is already allocated for overlapping dates.',
      },
    });
  }

  if (err && (err.code === '23514' || (err.message && err.message.includes('23514')))) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'DATABASE_CHECK_VIOLATION',
        message: 'Data violates database integrity rules.',
      },
    });
  }

  logger.error('Unhandled server error', {
    message: err?.message,
    path: req.originalUrl,
    method: req.method,
  });

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: env.isProd ? 'An unexpected error occurred' : err?.message || 'Internal server error',
    },
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
