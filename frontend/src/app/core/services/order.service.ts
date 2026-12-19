import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
import { CheckoutOutcome, Order, Preview } from '../../models/order.model';
import { Page } from '../../models/api-response.model';
@Injectable({providedIn:'root'})
export class OrderService {
  private readonly api = inject(ApiService);
  list(page = 1) { return this.api.get<Page<Order>>(e.orders,{page},true); }
  get(id:string) { return this.api.get<Order>(endpointId(e.orders,id),{},true); }
  tracking(id:string) { return this.api.get<Pick<Order,'orderId'|'status'|'paymentStatus'|'statusHistory'>>(endpointId(e.orders,id)+'/tracking',{},true); }
  invoice(id:string) { return this.api.get<Record<string,unknown>>(endpointId(e.orders,id)+'/invoice',{},true); }
  preview(addressId:string) { return this.api.data<Preview>('POST',e.orders+'/demo/preview',{addressId}); }
  place(addressId:string,paymentOutcome:CheckoutOutcome,key:string) { return this.api.data<Order>('POST',e.orders+'/demo',{addressId,paymentOutcome},key); }
  cancel(id:string,reason:string,key:string) { return this.api.data<Order>('POST',endpointId(e.orders,id)+'/cancel',{reason},key); }
}
