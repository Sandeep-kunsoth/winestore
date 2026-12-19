import { Injectable, inject } from '@angular/core';
import { Product } from '../../models/product.model';
import { Page, Query } from '../../models/api-response.model';
import { ApiService } from './api.service';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class ProductService {
  private readonly api = inject(ApiService);
  list(query:Query = {}, suffix = '') { return this.api.get<Page<Product>>(e.products + suffix,query); }
  get(id:string) { return this.api.get<Product>(endpointId(e.products,id)); }
  related(id:string) { return this.api.get<Page<Product>>(endpointId(e.products,id) + '/related',{limit:4}); }
  adminList(query:Query) { return this.api.get<Page<Product>>(e.admin + e.products,query,true); }
  adminGet(id:string) { return this.api.get<Product>(endpointId(e.admin + e.products,id),{},true); }
  save(body:FormData | Record<string,unknown>, id?:string) { return this.api.data<Product>(id?'PATCH':'POST',id?endpointId(e.products,id):e.products,body); }
  deactivate(id:string) { return this.api.data<Product>('DELETE',endpointId(e.products,id)); }
  activate(id:string) { return this.api.data<Product>('PATCH',endpointId(e.admin+e.products,id)+'/activate'); }
  feature(id:string, isFeatured:boolean) { return this.api.data<Product>('PATCH',endpointId(e.admin+e.products,id)+'/featured',{isFeatured}); }
}
