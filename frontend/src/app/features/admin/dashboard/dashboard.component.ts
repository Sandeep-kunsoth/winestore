import { Component,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { AdminRecord } from '../../../core/services/admin.service';
import { Resource } from '../../../shared/workflow';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { ChartCardComponent } from '../../../shared/components/chart-card/chart-card.component';
import { AdminAiComponent } from '../ai/admin-ai.component';
import { DataTableComponent,readPath } from '../../../shared/components/data-table/data-table.component';
import { readable,words } from '../../../shared/components/record-view/record-view.component';
@Component({imports:[RouterLink,ErrorMessageComponent,SkeletonLoaderComponent,ChartCardComponent,DataTableComponent,AdminAiComponent],templateUrl:'./dashboard.component.html',styleUrl:'./dashboard.component.scss'})
export class DashboardComponent {
  private readonly analytics=inject(AnalyticsService);
  readonly dashboard=new Resource<AdminRecord>();
  readonly metrics=[
    ['Total products','products.total','products'],['Active products','products.active','products'],['Inactive products','products.inactive','products'],
    ['Registered customers','customers.total','customers'],['Available stock units','inventory.availableUnits','inventory'],['Reserved units','inventory.reservedUnits','inventory'],
    ['Low-stock products','inventory.lowStockProducts','inventory/low-stock'],['Out-of-stock products','inventory.outOfStockProducts','inventory/out-of-stock'],
    ['Simulated orders','orders.total','orders'],['Simulated revenue','simulatedFinances.simulatedRevenuePaise','analytics/revenue'],
    ['Simulated refunds','simulatedFinances.simulatedRefundsPaise','payments'],['Pending reviews','pendingReviews','reviews'],
    ['Open support tickets','openSupportTickets','support'],['Unread notifications','unreadNotifications','notifications'],
  ];
  constructor(){this.load();}
  load(){this.dashboard.load(this.analytics.dashboard());}
  value(data:AdminRecord,path:string){return readable(readPath(data,path),path.split('.').at(-1));}
  rows(data:AdminRecord,path:string){const result=readPath(data,path);return Array.isArray(result)?result as AdminRecord[]:[];}
  statuses(data:AdminRecord){ return (readPath(data,'orders.statuses') as Record<string,number>) ?? {}; }
  orderLabels(data:AdminRecord){return Object.keys(this.statuses(data)).map(words);}
  orderData(data:AdminRecord){return [{label:'Orders',values:Object.values(this.statuses(data))}];}
  stockLabels(data:AdminRecord){return this.rows(data,'inventory.byCategory').map(row=>String(readPath(row,'category.name') ?? 'Uncategorized'));}
  stockData(data:AdminRecord){return [{label:'Available units',values:this.rows(data,'inventory.byCategory').map(row=>Number(row['availableUnits'] ?? row['availableStock'] ?? 0))},
  {label:'Reserved units',values:this.rows(data,'inventory.byCategory').map(row=>Number(row['reservedUnits'] ?? row['reservedStock'] ?? 0))}];}
}
