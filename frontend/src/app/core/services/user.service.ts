import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { CustomerDashboard, User } from '../../models/user.model';
import { Product } from '../../models/product.model';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
import { tap } from 'rxjs';
@Injectable({providedIn:'root'})
export class UserService {
  private readonly api = inject(ApiService);
  private readonly recent = e.users+'/recently-viewed';
  readonly guestRecent = signal<Product[]>([]);
  dashboard() { return this.api.get<CustomerDashboard>(e.users+'/dashboard',{},true); }
  profile() { return this.api.get<User>(e.users+'/profile',{},true); }
  save(body:unknown) { return this.api.request<User>('PATCH',e.users+'/profile',body); }
  deactivate(currentPassword:string) { return this.api.data<null>('DELETE',e.users+'/profile',{currentPassword}); }
  viewed() { return this.api.get<Product[]>(this.recent,{},true); }
  record(product:Product,customer:boolean) {
    if (!customer) { this.guestRecent.update(items => [product, ...items.filter(item => item._id !== product._id)].slice(0,20)); return; }
    return this.api.data<Product[]>('POST',endpointId(this.recent,product._id));
  }
  clearViews() { return this.api.data<Product[]>('DELETE',this.recent).pipe(tap(() => this.guestRecent.set([]))); }
}
