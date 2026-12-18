import { Response } from 'express';
import { HTTP_STATUS } from '../config/constants';
import { ApiErrorDetail, ApiErrorResponse, ApiMeta, ApiSuccessResponse } from '../types';

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'Success',
  statusCode: number = HTTP_STATUS.OK,
  meta?: ApiMeta
): Response<ApiSuccessResponse<T>> {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    message,
    data,
    ...(meta ? { meta } : {}),
  };
  return res.status(statusCode).json(payload);
}

export function sendCreated<T>(
  res: Response,
  data: T,
  message = 'Created successfully'
): Response<ApiSuccessResponse<T>> {
  return sendSuccess(res, data, message, HTTP_STATUS.CREATED);
}

export function sendError(
  res: Response,
  message: string,
  statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR,
  code = 'INTERNAL_ERROR',
  errors?: ApiErrorDetail[]
): Response<ApiErrorResponse> {
  const payload: ApiErrorResponse = {
    success: false,
    message,
    code,
    ...(errors && errors.length > 0 ? { errors } : {}),
  };
  return res.status(statusCode).json(payload);
}

export function sendCsv(res: Response, filename: string, csvContent: string): Response {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(HTTP_STATUS.OK).send(csvContent);
}
