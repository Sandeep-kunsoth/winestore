import { Injectable, inject } from '@angular/core';
import { OrderService } from './order.service';
import { ApiError } from '../interceptors/error.interceptor';
@Injectable({providedIn:'root'})
export class AgeVerificationService {
  private readonly orders = inject(OrderService);
  check(addressId:string) { return this.orders.preview(addressId); }
  disabled(error:unknown) { return error instanceof ApiError && error.status === 403 && /checkout is disabled/i.test(error.message); }
}
