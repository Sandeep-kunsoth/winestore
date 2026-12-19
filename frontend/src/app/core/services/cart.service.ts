import { Injectable, inject, signal } from '@angular/core';
import { tap } from 'rxjs';
import { ApiService } from './api.service';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
import { Cart } from '../../models/cart.model';
@Injectable({providedIn:'root'})
export class CartService {
  private readonly api = inject(ApiService);
  readonly state = signal<Cart | null>(null);
  private readonly items = e.cart+'/items';
  get() { return this.api.get<Cart>(e.cart,{},true).pipe(tap(cart => this.state.set(cart))); }
  add(productId:string,quantity:number) { return this.api.data<Cart>('POST',this.items,{productId,quantity}).pipe(tap(cart => this.state.set(cart))); }
  quantity(id:string,quantity:number) { return this.api.data<Cart>('PATCH',endpointId(this.items,id),{quantity}).pipe(tap(cart => this.state.set(cart))); }
  remove(id?:string) { return this.api.data<Cart>('DELETE',id ? endpointId(this.items,id) : e.cart).pipe(tap(cart => this.state.set(cart))); }
}
