import { Component,inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map,Observable } from 'rxjs';
import { InventoryService } from '../../../../core/services/inventory.service';
import { ProductService } from '../../../../core/services/product.service';
import { Inventory } from '../../../../models/inventory.model';
import { Page,Query } from '../../../../models/api-response.model';
import { Product } from '../../../../models/product.model';
import { AdminRecord } from '../../../../core/services/admin.service';
import { Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { DataTableComponent } from '../../../../shared/components/data-table/data-table.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { readable } from '../../../../shared/components/record-view/record-view.component';
@Component({imports:[RouterLink,RecordFormComponent,DataTableComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent],template:`
<header class="page-head"><h1>{{title()}}</h1><p>{{mode()==='pricing'?'Current catalog prices use exact integer paise.':'View available, reserved and adjusted units.'}}</p>
<div class="actions">@if(mode()==='pricing'){<a class="button secondary" routerLink="/admin/pricing/bulk">Bulk price updates</a>}
@else{<a routerLink="/admin/inventory">All inventory</a><a routerLink="/admin/inventory/low-stock">Low stock</a><a routerLink="/admin/inventory/out-of-stock">Out of stock</a>
<a routerLink="/admin/inventory/history">History</a><a class="button secondary" routerLink="/admin/inventory/import">Bulk adjustments and CSV</a>}</div></header>
<div class="stack">
<ws-error [message]="resource.error() || summary.error()" />
@if(mode()==='inventory' && summary.data();as loaded){
  <div class="metric-grid">@for(metric of metrics;track metric.key){<div class="metric"><span>{{metric.label}}</span><strong>{{display(metric.key)}}</strong></div>}</div>
}
<div class="panel"><ws-record-form [fields]="fields()" submitLabel="Apply filters" (submitted)="filter($event)" /></div>
@if(resource.busy()){<ws-skeleton />}
@else{<ws-data-table [rows]="resource.data()?.items ?? []" [columns]="columns()" [label]="title()">
@if(mode()!=='history'){<ng-template #rowActions let-row>
  @if(mode()==='pricing'){<a [routerLink]="['/admin/pricing',row._id]">Manage price</a>}
  @else{<a [routerLink]="['/admin/inventory',row.product._id]">Manage stock</a>}
</ng-template>}
</ws-data-table>}
<ws-pagination [page]="resource.data()?.pagination ?? null" (change)="load($event)" /></div>`})
export class AdminStockComponent {
  private readonly inventory=inject(InventoryService);private readonly products=inject(ProductService);
  readonly resource=new Resource<Page<AdminRecord>>();readonly summary=new Resource<AdminRecord>();
  readonly mode=signal('inventory');private query:Query={};
  readonly metrics=[{key:'totalAvailableUnits',label:'Available units'},{key:'totalReservedUnits',label:'Reserved units'},
  {key:'lowStockProducts',label:'Low-stock products'},{key:'outOfStockProducts',label:'Out-of-stock products'},{key:'inventoryValuePaise',label:'Catalog inventory value'}];
  constructor(){inject(ActivatedRoute).data.pipe(takeUntilDestroyed()).subscribe(data=>{this.mode.set(String(data['mode'] ?? 'inventory'));this.query={};if(this.mode()==='inventory')this.summary.load(this.inventory.summary());this.load();});}
  title(){return ({pricing:'Pricing',inventory:'Inventory','low-stock':'Low-stock inventory','out-of-stock':'Out-of-stock inventory',history:'Inventory history'})[this.mode()] ?? 'Inventory';}
  columns(){
    if(this.mode()==='pricing')return ['name','sku','pricePaise','isActive'];
    if(this.mode()==='history')return ['sku','adjustmentType','previousStock','updatedStock','reason','createdAt'];
    return [{key:'product.name',label:'Product'},{key:'product.sku',label:'SKU'},'availableStock','reservedStock','lowStockThreshold','status'];
  }
  fields():Field[]{
    return this.mode()==='history'?[{key:'adjustmentType',label:'Adjustment type',type:'select',options:['restock','reduction','correction','damaged','returned'].map(value=>({value,label:value}))}]:
      [{key:'q',label:'Search by product or SKU',maxLength:100},{key:'isActive',label:'Product status',type:'select',options:[{value:'true',label:'Active'},{value:'false',label:'Inactive'}]}];
  }
  load(page=1){
    const query={...this.query,page};const mode=this.mode();
    if(mode==='history')this.resource.load(this.inventory.history(query),true);
    else{
      const request:Observable<Page<Product|Inventory>>=mode==='pricing'?this.products.adminList(query):this.inventory.list(query,mode==='inventory'?'':'/'+mode);
      this.resource.load(request.pipe(map(data=>({...data,items:data.items.map(item=>({...item}))}))),true);
    }
  }
  filter(query:FormValues){this.query=query;this.load();}
  display(key:string){return readable(this.summary.data()?.[key],key);}
}
