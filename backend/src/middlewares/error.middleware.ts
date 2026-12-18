import { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../config/constants';
import { env } from '../config/environment';
import { AppError, logger, NotFoundError, sendError } from '../utils';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error(`${req.method} ${req.originalUrl} -> ${err.message}`, { code: err.code });
    } else {
      logger.warn(`${req.method} ${req.originalUrl} -> ${err.message}`, { code: err.code });
    }

    sendError(res, err.message, err.statusCode, err.code, err.errors);
    return;
  }

  const message =
    err instanceof Error ? err.message : 'An unexpected internal error occurred';

  logger.error(`Unhandled error on ${req.method} ${req.originalUrl}: ${message}`, {
    stack: err instanceof Error ? err.stack : undefined,
  });

  sendError(
    res,
    env.NODE_ENV === 'production' ? 'Internal server error' : message,
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
    'INTERNAL_ERROR'
  );
}
