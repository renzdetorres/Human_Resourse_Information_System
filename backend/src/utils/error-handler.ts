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

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(message, HTTP_STATUS.TOO_MANY_REQUESTS, 'TOO_MANY_REQUESTS');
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
    case '23001':
      return new ConflictError(msg);
    case '22007':
    case '22008':
    case '22023':
    case '22P02':
    case '23502':
    case '23503':
    case '23514':
    case 'P0001':
      return new BadRequestError(msg);
    case 'PGRST202':
      return new AppError(
        'Database RPC function not found or signature mismatch. Ensure migrations 001-004 are applied.',
        HTTP_STATUS.INTERNAL_SERVER_ERROR,
        'RPC_NOT_FOUND'
      );
    default:
      return new AppError(msg, HTTP_STATUS.INTERNAL_SERVER_ERROR, code || 'DATABASE_ERROR');
  }
}
