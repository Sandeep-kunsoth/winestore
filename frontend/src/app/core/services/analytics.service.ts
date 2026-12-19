import { Injectable, inject } from '@angular/core';
import { AdminService } from './admin.service';
import { Query } from '../../models/api-response.model';
@Injectable({providedIn:'root'})
export class AnalyticsService {
  private readonly admin = inject(AdminService);
  dashboard() { return this.admin.get('/dashboard'); }
  report(type:string,query:Query) { return this.admin.get(type==='reports'?'/reports':'/analytics/'+type,query); }
  export(query:Query) { return this.admin.csv('/reports/export',query); }
}
