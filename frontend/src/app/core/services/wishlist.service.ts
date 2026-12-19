import { Injectable, inject, signal } from '@angular/core';
import { tap } from 'rxjs';
import { ApiService } from './api.service';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
import { Wishlist } from '../../models/wishlist.model';
@Injectable({providedIn:'root'})
export class WishlistService {
  private readonly api = inject(ApiService);
  readonly state = signal<Wishlist | null>(null);
  private readonly items = e.wishlist+'/items';
  get() { return this.api.get<Wishlist>(e.wishlist,{},true).pipe(tap(list => this.state.set(list))); }
  add(productId:string) { return this.api.data<Wishlist>('POST',this.items,{productId}).pipe(tap(list => this.state.set(list))); }
  remove(id?:string) { return this.api.data<Wishlist>('DELETE',id ? endpointId(this.items,id) : e.wishlist).pipe(tap(list => this.state.set(list))); }
}
