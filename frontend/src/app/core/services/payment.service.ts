import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Payment } from '../../models/payment.model';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class PaymentService {
  private readonly api = inject(ApiService);
  get(orderId:string) { return this.api.get<Payment>(endpointId(e.payments,orderId),{},true); }
}
