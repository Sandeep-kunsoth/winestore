import { Paise } from './api-response.model';
import { Product } from './product.model';
export interface CartItem { _id: string; product: Product | null; quantity: number; available: boolean; lineTotalPaise: Paise | null; }
export interface Cart { _id: string; items: CartItem[]; itemCount: number; subtotalPaise: Paise; currency: 'INR'; }
