import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Query } from '../../models/api-response.model';
import { endpoints as e } from '../constants/api-endpoints';
export type AdminRecord = Record<string,unknown>;
@Injectable({providedIn:'root'})
export class AdminService {
  private readonly api = inject(ApiService);
  get<T = AdminRecord>(path:string,query?:Query) { return this.api.get<T>(e.admin+path,query,true); }
  write<T = AdminRecord>(method:'POST'|'PATCH'|'DELETE',path:string,body?:unknown,key?:string) { return this.api.data<T>(method,e.admin+path,body,key); }
  csv(path:string,query:Query) { return this.api.csv(e.admin+path,query); }
}
