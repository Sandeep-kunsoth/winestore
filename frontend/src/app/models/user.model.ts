import { Address } from './address.model';
import { Order } from './order.model';
import { Product } from './product.model';
export type Role = 'customer' | 'admin';
export interface User { _id: string; fullName: string; email: string; mobileNumber?: string; state?: string; dateOfBirth?: string;
  profileImage?: string | null; role: Role; emailVerified: boolean; status: string; }
export interface Session { user: User; role: Role; accessToken: string; redirectPath: string; expiresIn: number; }
export interface CustomerDashboard {
  profile: User; cartItemCount: number; wishlistCount: number; recentOrders: Order[]; addresses: Address[];
  unreadNotifications: number; recentlyViewed: Product[]; orderStatusSummary: Record<string, number>; supportTicketSummary: Record<string, number>;
}

