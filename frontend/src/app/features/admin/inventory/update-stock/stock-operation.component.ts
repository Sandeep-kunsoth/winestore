import { Component,computed,inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { InventoryService } from '../../../../core/services/inventory.service';
import { ProductService } from '../../../../core/services/product.service';
import { IdempotencyService } from '../../../../core/services/idempotency.service';
import { Inventory } from '../../../../models/inventory.model';
import { Product } from '../../../../models/product.model';
import { Page } from '../../../../models/api-response.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { DataTableComponent,DataRow } from '../../../../shared/components/data-table/data-table.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { PricePipe } from '../../../../shared/pipes/price.pipe';
const operationReason:Field={key:'reason',label:'Reason',type:'textarea',required:true,maxLength:500};
@Component({imports:[RouterLink,RecordFormComponent,DataTableComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent,PricePipe],template:`
<header class="page-head"><h1>{{pricing()?'Manage price':'Manage stock'}}</h1><a [routerLink]="pricing()?'/admin/pricing':'/admin/inventory'">Back to {{pricing()?'pricing':'inventory'}}</a></header>
<ws-error [message]="stock.error() || product.error() || action.error() || history.error()" />
@if(product.busy()){<ws-skeleton />}
@if(product.data();as item){
  <div class="stack">
  <section class="panel stack"><div><h2>{{item.name}}</h2><p>{{item.sku}}</p></div>
    @if(pricing()){<strong>Current price · {{item.pricePaise | inr}}</strong>}
    @else if(stock.data();as levels){<div class="content-grid"><div>Available <strong>{{levels.availableStock}}</strong></div><div>Reserved <strong>{{levels.reservedStock}}</strong></div>
    <div>Low-stock threshold <strong>{{levels.lowStockThreshold}}</strong></div><div>Status <strong>{{levels.status}}</strong></div></div>}
    @else if(!stock.busy()){<p>Inventory has not been initialized for this product.</p>}
  </section>
  <div class="content-grid"><section class="panel"><h2>{{pricing()?'Set price':'Adjust stock'}}</h2>
  <ws-record-form [fields]="pricing()?priceFields:stockFields" [values]="priceValues()" [busy]="action.busy()" (submitted)="save(pricing()?'price':'adjust',$event)" />
  </section>
  @if(!pricing()){<section class="panel"><h2>Low-stock threshold</h2>
  <ws-record-form [fields]="thresholdFields" [values]="thresholdValues()" [busy]="action.busy()" (submitted)="save('threshold',$event)" /></section>}</div>
  <section class="stack"><h2>{{pricing()?'Price history':'Inventory history'}}</h2>
  @if(history.busy()){<ws-skeleton [slots]="[0]" />}
  @else{<ws-data-table [rows]="history.data()?.items ?? []" [columns]="pricing()?['previousPricePaise','newPricePaise','reason','createdAt']:['adjustmentType','previousStock','updatedStock','previousReservedStock','updatedReservedStock','reason','createdAt']" />}
  <ws-pagination [page]="history.data()?.pagination ?? null" (change)="loadHistory($event)" /></section></div>
}`})
export class StockOperationComponent {
  private readonly inventory=inject(InventoryService);private readonly products=inject(ProductService);private readonly keys=inject(IdempotencyService);
  readonly product=new Resource<Product>();readonly stock=new Resource<Inventory>();readonly history=new Resource<Page<DataRow>>();readonly action=new Action();
  readonly id=signal('');readonly pricing=signal(false);
  readonly priceValues=computed<FormValues>(():FormValues=>this.pricing()?{pricePaise:this.product.data()?.pricePaise ?? null}:{});
  readonly thresholdValues=computed<FormValues>(()=>({lowStockThreshold:this.stock.data()?.lowStockThreshold ?? null}));
  readonly priceFields:Field[]=[{key:'pricePaise',label:'New price (paise)',type:'number',required:true,min:0,max:Number.MAX_SAFE_INTEGER},operationReason];
  readonly thresholdFields:Field[]=[{key:'lowStockThreshold',label:'Low-stock threshold',type:'number',required:true,min:0,max:Number.MAX_SAFE_INTEGER},operationReason];
  readonly stockFields:Field[]=[{key:'adjustmentType',label:'Adjustment type',type:'select',required:true,
  options:['restock','reduction','correction','damaged','returned'].map(value=>({value,label:value})),hint:'A correction sets the available quantity to the entered value.'},
  {key:'quantity',label:'Quantity',type:'number',required:true,min:0,max:Number.MAX_SAFE_INTEGER},operationReason];
  constructor(){const route=inject(ActivatedRoute);route.paramMap.pipe(takeUntilDestroyed()).subscribe(params=>{this.id.set(params.get('id') ?? '');this.pricing.set(route.snapshot.data['mode']==='pricing');this.load();});}
  load(){const id=this.id();this.product.load(this.products.adminGet(id));if(!this.pricing())this.stock.load(this.inventory.get(id));this.loadHistory();}
  loadHistory(page=1){this.history.load(this.pricing()?this.inventory.priceHistory(this.id(),{page}):this.inventory.history({page},this.id()));}
  save(mode:'price'|'adjust'|'threshold',values:FormValues){
    if(mode==='adjust' && Number(values['quantity'])===0 && values['adjustmentType']!=='correction'){this.action.error.set('Only corrections can use zero quantity.');return;}
    const id=this.id();const body={...values,reason:String(values['reason']).trim()};
    this.action.run(()=>this.keys.run(mode+':'+id,body,key=>mode==='price'?this.inventory.price(id,body,key):this.inventory.adjust(id,mode,body,key)),()=>this.load(),mode==='price'?'Price updated.':'Inventory updated.');
  }
}
