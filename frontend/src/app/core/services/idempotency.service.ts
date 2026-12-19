import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { firstValueFrom, Observable } from 'rxjs';

@Injectable({providedIn:'root'})
export class IdempotencyService {
  private readonly auth = inject(AuthService);
  async run<T>(scope:string, body:unknown, request:(key:string)=>Observable<T>):Promise<T> {
    const data = body instanceof File ? await body.arrayBuffer() : new TextEncoder().encode(JSON.stringify(body));
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)), byte=>byte.toString(16).padStart(2,'0')).join('');
    const slot = 'winestore.operation:' + this.auth.user()?._id + ':' + scope + ':' + hash;
    const key = sessionStorage.getItem(slot) ?? crypto.randomUUID();
    sessionStorage.setItem(slot,key);
    const result = await firstValueFrom(request(key));
    sessionStorage.removeItem(slot);
    return result;
  }
}
