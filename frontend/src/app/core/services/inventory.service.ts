import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { BatchResult, Inventory } from '../../models/inventory.model';
import { Page, Query } from '../../models/api-response.model';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class InventoryService {
  private readonly api = inject(ApiService);
  list(query:Query, suffix='') { return this.api.get<Page<Inventory>>(e.inventory+suffix,query,true); }
  summary() { return this.api.get<Record<string,unknown>>(e.inventory+'/summary',{},true); }
  get(id:string) { return this.api.get<Inventory>(endpointId(e.inventory,id),{},true); }
  history(query:Query,id?:string) { return this.api.get<Page<Record<string,unknown>>>((id?endpointId(e.inventory,id):e.inventory)+'/history',query,true); }
  adjust(id:string,op:'adjust'|'threshold',body:unknown,key:string) { return this.api.data<unknown>('PATCH',endpointId(e.inventory,id)+'/'+op,body,key); }
  price(id:string,body:unknown,key:string) { return this.api.data<unknown>('PATCH',endpointId(e.products,id)+'/price',body,key); }
  priceHistory(id:string,query:Query) { return this.api.get<Page<Record<string,unknown>>>(endpointId(e.admin+e.products,id)+'/price-history',query,true); }
  bulk(path:string,method:'POST'|'PATCH',body:unknown,key?:string) { return this.api.request<BatchResult>(method,path,body,true,key); }
}
