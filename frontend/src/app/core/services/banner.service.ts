import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Banner } from '../../models/banner.model';
import { endpoints as e } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class BannerService {
  private readonly api = inject(ApiService);
  list() { return this.api.get<Banner[]>(e.banners); }
}
