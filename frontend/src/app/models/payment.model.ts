import { Paise } from './api-response.model';
export interface Payment { _id:string; order:string; amountPaise:Paise; refundedAmountPaise?:Paise; status:string; currency:string; mode:'simulated'; }
