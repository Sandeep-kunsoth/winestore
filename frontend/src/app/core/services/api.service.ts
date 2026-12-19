import { HttpClient, HttpContext, HttpContextToken, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse, Query } from '../../models/api-response.model';

export const PROTECTED = new HttpContextToken(() => false);
const options = (authenticated = false, query:Query = {}, headers?:HttpHeaders) => ({
  context: new HttpContext().set(PROTECTED, authenticated), headers,
  params: new HttpParams({fromObject:Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '' && value != null).map(([key,value]) => [key, String(value)]))}),
});
@Injectable({providedIn:'root'})
export class ApiService {
  private readonly http = inject(HttpClient);
  get<T>(path:string, query?:Query, authenticated = false) {
    return this.http.get<ApiResponse<T>>(environment.apiBase + path, options(authenticated, query)).pipe(map(result => result.data));
  }
  request<T>(method:'POST'|'PATCH'|'DELETE', path:string, body?:unknown, authenticated = true, key?:string) {
    const headers = key ? new HttpHeaders({'Idempotency-Key':key}) : undefined;
    return this.http.request<ApiResponse<T>>(method, environment.apiBase + path, {body,...options(authenticated, {}, headers)});
  }
  data<T>(method:'POST'|'PATCH'|'DELETE', path:string, body?:unknown, key?:string) {
    return this.request<T>(method,path,body,true,key).pipe(map(result => result.data));
  }
  csv(path:string, query:Query) {
    return this.http.get(environment.apiBase + path, {...options(true,query),responseType:'blob'});
  }
}
export const productPlaceholder = '/uploads/products/placeholder.svg';
export function imageUrl(path:string | null | undefined, fallback = productPlaceholder) {
  if (path && /^\/uploads\/products\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/){2}[a-z0-9]+(?:-[a-z0-9]+)*-\d+ml(?:-[a-z0-9]+)?\.webp$/.test(path)) return environment.assetBase + path;
  if (path && /^\/uploads\/(?:products|banners)\/[\w.-]+$/.test(path)) return environment.assetBase + path;
  if (path && /^\/images\/[\w.-]+$/.test(path)) return path;
  if (path && URL.canParse(path)) {
    const url = new URL(path);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  }
  return fallback;
}

