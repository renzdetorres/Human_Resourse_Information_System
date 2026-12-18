import { NextFunction, Request, Response } from 'express';
import { AnyZodObject, ZodEffects, ZodError, ZodSchema } from 'zod';
import { ApiErrorDetail } from '../types';
import { ValidationError } from '../utils';

type ValidationTarget = 'body' | 'query' | 'params';

function formatZodIssues(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || undefined,
    message: issue.message,
  }));
}

function createValidator(target: ValidationTarget, schema: ZodSchema | AnyZodObject | ZodEffects<AnyZodObject>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req[target]);
    if (!parsed.success) {
      next(new ValidationError(`Invalid request ${target}`, formatZodIssues(parsed.error)));
      return;
    }

    // Express 5 defines `req.query` as getter-only in some environments, so only reassign body/params directly or use defineProperty for query if needed
    if (target === 'body') {
      req.body = parsed.data;
    } else if (target === 'params') {
      req.params = parsed.data;
    } else {
      Object.defineProperty(req, 'query', {
        value: parsed.data,
        writable: true,
        configurable: true,
      });
    }

    next();
  };
}

export const validateBody = (schema: ZodSchema) => createValidator('body', schema);
export const validateQuery = (schema: ZodSchema) => createValidator('query', schema);
export const validateParams = (schema: ZodSchema) => createValidator('params', schema);
