import { Product } from './product.model';
export interface WishlistItem { _id: string; product: Product | null; available: boolean; }
export interface Wishlist { _id: string; items: WishlistItem[]; }
