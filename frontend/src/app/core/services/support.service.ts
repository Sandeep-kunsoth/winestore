import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Ticket } from '../../models/support.model';
import { Page } from '../../models/api-response.model';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class SupportService {
  private readonly api = inject(ApiService);
  list(page=1) { return this.api.get<Page<Ticket>>(e.support,{page},true); }
  get(id:string) { return this.api.get<Ticket>(endpointId(e.support,id),{},true); }
  create(body:unknown) { return this.api.data<Ticket>('POST',e.support,body); }
  reply(id:string,message:string) { return this.api.data<Ticket>('POST',endpointId(e.support,id)+'/reply',{message}); }
  close(id:string) { return this.api.data<Ticket>('PATCH',endpointId(e.support,id)+'/close'); }
}
