import { Named } from './api-response.model';
export type Classification = 'alcoholic' | 'non-alcoholic';
export interface Stock { availableStock: number; inStock: boolean; status?: 'in-stock' | 'low-stock' | 'out-of-stock'; reservedStock?: number; }
export interface Product {
  _id: string; name: string; sku: string; slug: string; description: string; images: string[];
  pricePaise: number; category: Named; subcategory: Named; brand: Named; countryOfOrigin: string;
  volumeMl: number; alcoholPercentage?: number|null; imageStatus?: 'pending'|'verified'|'omitted'; classification: Classification; averageRating: number; reviewCount: number;
  originCollection: 'indian' | 'international'; stock: Stock; stateOfOrigin?: string|null; isActive?: boolean;
  isPublished?: boolean; isFeatured?: boolean; createdAt: string;
}

