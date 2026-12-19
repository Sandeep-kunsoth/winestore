import { Component,inject,signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Page,Query } from '../../../../models/api-response.model';
import { Product } from '../../../../models/product.model';
import { ProductService } from '../../../../core/services/product.service';
import { AdminRecord } from '../../../../core/services/admin.service';
import { Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { DataTableComponent } from '../../../../shared/components/data-table/data-table.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
@Component({imports:[RouterLink,RecordFormComponent,DataTableComponent,PaginationComponent,ErrorMessageComponent,SkeletonLoaderComponent],template:`
<header class="page-head between"><div><h1>Products</h1><p>Manage fictional beverages and publication status.</p></div><a class="button" routerLink="/admin/products/new">Add product</a></header>
<div class="stack"><div class="panel"><ws-record-form [fields]="fields" submitLabel="Search products" (submitted)="search($event)" /></div>
<ws-error [message]="products.error()" />
@if(products.busy()){<ws-skeleton /> }
@else{<ws-data-table label="Products" [rows]="rows()" [columns]="columns">
<ng-template #rowActions let-row><a [routerLink]="['/admin/products',row._id]">View</a> · <a [routerLink]="['/admin/products',row._id,'edit']">Edit</a></ng-template>
</ws-data-table>}
<ws-pagination [page]="products.data()?.pagination ?? null" (change)="load($event)" /></div>`})
export class AdminProductsComponent {
  private readonly service=inject(ProductService);private readonly query=signal<Query>({});
  readonly products=new Resource<Page<Product>>();
  readonly columns=['name','sku',{key:'category.name',label:'Category'},'pricePaise',{key:'stock.availableStock',label:'Available'},'isActive','isPublished','isFeatured'];
  readonly fields:Field[]=[{key:'q',label:'Product name, SKU or brand',maxLength:100},{key:'isActive',label:'Active status',type:'select',options:[{value:'true',label:'Active'},{value:'false',label:'Inactive'}]},
  {key:'isPublished',label:'Publication status',type:'select',options:[{value:'true',label:'Published'},{value:'false',label:'Draft'}]}];
  constructor(){this.load();}
  rows(){return (this.products.data()?.items ?? []) as unknown as AdminRecord[];}
  search(query:FormValues){this.query.set(query);this.load();}
  load(page=1){this.products.load(this.service.adminList({...this.query(),page}));}
}
