import { Named } from './api-response.model';
export interface Inventory { _id:string; product:Named & { sku:string }; availableStock:number; reservedStock:number; lowStockThreshold:number; status:string; }
export interface BatchResult { rows?: Record<string,unknown>[]; [key:string]:unknown; }
