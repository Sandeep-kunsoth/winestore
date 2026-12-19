import { Paise } from './api-response.model';
export interface OrderLine { product:string; name:string; sku:string; volumeMl:number; quantity:number; unitPricePaise:Paise; lineTotalPaise:Paise; }
export interface StatusEntry { status:string; changedAt:string; reason?:string; }
export interface Order { _id:string; orderId:string; status:string; paymentStatus:string; totalPaise:Paise; subtotalPaise:Paise; deliveryChargePaise:Paise;
  currency:string; mode:'simulated'; items:OrderLine[]; statusHistory:StatusEntry[]; createdAt:string; }
export interface Preview { mode:'simulated'; demonstration:boolean; currency:string; items:OrderLine[]; subtotalPaise:Paise; deliveryChargePaise:Paise; totalPaise:Paise; educationalNotice?:boolean; }
export type CheckoutOutcome = 'success' | 'failure' | 'pending';

