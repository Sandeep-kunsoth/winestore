import { Named } from './api-response.model';
export interface Category extends Named { navLabel?:string; icon?:string; }
export interface Subcategory extends Named { category: Named | string; }

