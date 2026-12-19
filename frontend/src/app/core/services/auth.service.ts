import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, defer, finalize, firstValueFrom, map, of, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../models/api-response.model';
import { Session, User } from '../../models/user.model';
import { ApiService } from './api.service';
import { endpoints as e } from '../constants/api-endpoints';

export const SESSION_REQUEST = new HttpContextToken(() => false);
const marker = 'winestore.session';
async function sessionLock<T>(fn:() => Promise<T>):Promise<T> {
  return navigator.locks ? await navigator.locks.request('winestore-refresh-cookie', fn) : await fn();
}
@Injectable({providedIn:'root'})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);
  private readonly session = signal<Session | null>(null);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.accessToken ?? null);
  private refreshing?: Observable<Session | null>;
  private revision = 0;

  private send<T>(action:string, body:unknown = null) {
    return this.http.post<ApiResponse<T>>(environment.apiBase + e.auth + '/' + action, body, {
      headers:{'X-CSRF-Protection':'1'}, withCredentials:true, context:new HttpContext().set(SESSION_REQUEST,true),
    });
  }
  private accept(session:Session) {
    this.session.set(session);
    localStorage.setItem(marker, '1');
  }
  clear() {
    this.revision++;
    this.session.set(null);
    localStorage.removeItem(marker);
  }
  restore() {
    return this.user() ? of(this.user()) : localStorage.getItem(marker) ? this.refresh().pipe(map(session => session?.user ?? null)) : of(null);
  }
  refresh():Observable<Session | null> {
    if (!this.refreshing) {
      const revision = this.revision;
      this.refreshing = defer(() => sessionLock(async () => {
        if (revision !== this.revision) return null;
        const {data} = await firstValueFrom(this.send<Session>('refresh'));
        if (revision !== this.revision) return null;
        this.accept(data);
        return data;
      })).pipe(
        catchError((error:unknown) => {
          if (revision === this.revision && error instanceof HttpErrorResponse && [401,403].includes(error.status)) this.clear();
          return of(null);
        }),
        finalize(() => { this.refreshing = undefined; }),
        shareReplay({bufferSize:1,refCount:false}),
      );
    }
    return this.refreshing;
  }
  login(body:{ email:string; password:string }) {
    const revision = ++this.revision;
    return defer(() => sessionLock(() => firstValueFrom(this.send<Session>('login',body)))).pipe(
      tap(({data}) => { if (revision === this.revision) this.accept(data); }), map(({data}) => data),
    );
  }
  register(body:unknown) {
    const revision = ++this.revision;
    return defer(() => sessionLock(() => firstValueFrom(this.send<Session>('register',body)))).pipe(
      tap(({data}) => { if (revision === this.revision) this.accept(data); }), map(({data}) => data),
    );
  }
  logout() {
    return defer(() => sessionLock(() => firstValueFrom(this.send<null>('logout')))).pipe(tap(() => this.clear()));
  }
  updateUser(user:User) {
    this.session.update(session => session ? {...session, user} : null);
  }
  action(action:'register'|'verify-email'|'resend-verification'|'forgot-password'|'reset-password', body:unknown) {
    return this.api.request<null>('POST', e.auth + '/' + action, body, false);
  }
  changePassword(body:unknown) {
    return this.api.request<null>('PATCH', e.auth + '/change-password',body).pipe(tap(() => this.clear()));
  }
}
