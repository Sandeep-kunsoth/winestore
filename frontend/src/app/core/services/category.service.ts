import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Category, Subcategory } from '../../models/category.model';
import { endpoints as e } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class CategoryService {
  private readonly api = inject(ApiService);
  list(admin = false) { return this.api.get<Category[]>(admin ? e.admin+e.categories : e.categories,{},admin); }
  subcategories(admin = false) { return this.api.get<Subcategory[]>(admin ? e.admin+e.subcategories : e.subcategories,{},admin); }
}
