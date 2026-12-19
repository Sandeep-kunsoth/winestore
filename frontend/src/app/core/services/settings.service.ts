import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { endpoints as e } from '../constants/api-endpoints';
import { Observable,shareReplay } from 'rxjs';
export interface PublicSettings { storeName:string; storeDescription?:string; supportEmail?:string; contactInformation?:string;
  storeLogo?:string; publicAnnouncement?:string; maintenanceMode:boolean; currency:'INR';
  homepage:{showBanners:boolean;showFeatured:boolean;showNewArrivals:boolean}; featureFlags:{catalogEnabled:boolean;reviewsEnabled:boolean;supportEnabled:boolean}; }
@Injectable({providedIn:'root'})
export class SettingsService {
  private readonly api = inject(ApiService);
  private cached?: Observable<PublicSettings>;
  get publicSettings() {
    return this.cached ??= this.api.get<PublicSettings>(e.settings+'/public').pipe(shareReplay({bufferSize:1,refCount:false}));
  }
  invalidate() { this.cached=undefined; }
}
