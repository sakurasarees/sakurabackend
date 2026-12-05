import { logger } from "../config/logger.js";
import { isProd } from "../config/env.js";

export const notFoundHandler = (req, res, next) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
};

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || "Internal Server Error";
  let details = err.details || undefined;

  // Normalize known infrastructure and upload errors without exposing internals.
  if (err.name === "MulterError") {
    status = err.code === "LIMIT_FILE_SIZE" || err.code === "LIMIT_FILE_COUNT" ? 413 : 400;
    message = err.code === "LIMIT_FILE_SIZE" ? "Uploaded file is too large" : "Invalid upload request";
  } else if (err.name === "ValidationError") {
    status = 400;
    message = "Validation failed";
    details = Object.values(err.errors).map((e) => e.message);
  } else if (err.name === "VersionError") {
    status = 409;
    message = "This record was changed by another request. Refresh and try again.";
  } else if (err.name === "CastError") {
    status = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {})[0];
    message = `${field} already exists`;
  } else if (err.name === "JsonWebTokenError") {
    status = 401;
    message = "Invalid token";
  } else if (err.name === "TokenExpiredError") {
    status = 401;
    message = "Token expired";
  }

  if (status >= 500) {
    logger.error({ err, path: req.originalUrl }, message);
  } else {
    logger.warn({ path: req.originalUrl }, message);
  }

  res.status(status).json({
    message: isProd && status >= 500 ? "Internal server error" : message,
    details: isProd && status >= 500 ? undefined : details,
    ...(isProd ? {} : { stack: err.stack }),
  });
};
