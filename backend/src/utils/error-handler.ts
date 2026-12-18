import { HTTP_STATUS } from '../config/constants';
import { ApiErrorDetail } from '../types';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;
  public readonly errors?: ApiErrorDetail[];

  constructor(
    message: string,
    statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR,
    code = 'INTERNAL_ERROR',
    errors?: ApiErrorDetail[]
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    this.errors = errors;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', errors?: ApiErrorDetail[]) {
    super(message, HTTP_STATUS.BAD_REQUEST, 'BAD_REQUEST', errors);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(message, HTTP_STATUS.FORBIDDEN, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, HTTP_STATUS.NOT_FOUND, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super(message, HTTP_STATUS.CONFLICT, 'CONFLICT');
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', errors?: ApiErrorDetail[]) {
    super(message, HTTP_STATUS.UNPROCESSABLE_ENTITY, 'VALIDATION_ERROR', errors);
  }
}

interface PostgresLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

/**
 * Translates PostgreSQL / PostgREST / Supabase errors into semantic AppError instances.
 */
export function mapSupabaseError(error: PostgresLikeError, fallbackMessage = 'Database operation failed'): AppError {
  const code = error.code ?? '';
  const msg = error.message || fallbackMessage;

  switch (code) {
    case '42501':
      return new ForbiddenError(msg);
    case 'P0002':
    case 'PGRST116':
      return new NotFoundError(msg);
    case '23505':
      return new ConflictError(msg);
    case '22023':
    case '22P02':
    case '23502':
    case '23503':
    case '23514':
      return new BadRequestError(msg);
    default:
      return new AppError(msg, HTTP_STATUS.INTERNAL_SERVER_ERROR, code || 'DATABASE_ERROR');
  }
}
