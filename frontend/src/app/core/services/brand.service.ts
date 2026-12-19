import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Brand } from '../../models/brand.model';
import { endpoints as e } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class BrandService {
  private readonly api = inject(ApiService);
  list(admin = false) { return this.api.get<Brand[]>(admin ? e.admin+e.brands : e.brands,{},admin); }
}
