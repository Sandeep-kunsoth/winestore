export interface ApiResponse<T> { success: boolean; message: string; data: T; }
export interface Pagination { page: number; limit: number; total: number; totalPages: number; }
export interface Page<T> { items: T[]; pagination: Pagination; }
export type Query = Record<string, string | number | boolean | null | undefined>;
export type Paise = number | string;
export interface Named { _id: string; name: string; slug: string; isActive?: boolean; productCount?: number; description?: string; }
export interface Identified { _id: string; }

