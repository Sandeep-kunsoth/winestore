import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { ApiResponse } from '../../models/api-response.model';

export class ApiError extends Error {
  constructor(readonly status:number, message:string, readonly data:unknown = null) { super(message); }
}
const messages: Record<number,string> = {
  0:'The API is unreachable. Check your connection and try again.',
  400:'Check the submitted values.', 401:'Sign in to continue.', 403:'This action is unavailable for this account.',
  404:'The requested record could not be found.', 409:'The record has changed. Refresh and try again.',
  429:'Too many requests. Wait before trying again.',500:'The server could not complete the request.',
  503:'The service is temporarily unavailable. If retrying an existing operation, keep its details unchanged.',
};
export const errorInterceptor:HttpInterceptorFn = (request,next) => next(request).pipe(catchError((error:unknown) => {
  if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
  const payload = error.error as Partial<ApiResponse<unknown>> | null;
  const message = typeof payload?.message === 'string' ? payload.message : messages[error.status] ?? 'The request could not be completed.';
  return throwError(() => new ApiError(error.status,message,payload?.data));
}));
export function messageOf(error:unknown):string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}
