import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService, SESSION_REQUEST } from '../services/auth.service';
import { PROTECTED } from '../services/api.service';
export const authInterceptor:HttpInterceptorFn = (request,next) => {
  if (request.context.get(SESSION_REQUEST) || !request.context.get(PROTECTED)) return next(request);
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();
  const userId = auth.user()?._id;
  const authorized = (value:string | null) => value ? request.clone({setHeaders:{Authorization:'Bearer ' + value}}) : request;
  const resume = (accessToken:string, owner:string | undefined, prior:HttpErrorResponse) => {
    if (owner !== userId) return throwError(() => prior);
    if (['GET','HEAD'].includes(request.method) || request.headers.has('Idempotency-Key')) return next(authorized(accessToken));
    return throwError(() => new HttpErrorResponse({status:401,error:{message:'Your session was restored. Submit this change again.'}}));
  };
  return next(authorized(token)).pipe(catchError((error:unknown) => {
    if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !token) return throwError(() => error);
    // A 401 from a password check means reauthentication failed inside the handler.
    if (/current password|password is incorrect/i.test(String(error.error?.message ?? ''))) return throwError(() => error);
    const current = auth.token();
    if (current && current !== token) return resume(current,auth.user()?._id,error);
    return auth.refresh().pipe(switchMap(session => {
      if (session) return resume(session.accessToken,session.user._id,error);
      if (!auth.user()) void router.navigate(['/auth/login'],{queryParams:{returnUrl:router.url}});
      return throwError(() => error);
    }));
  }));
};
