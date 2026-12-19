import { Component,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Brand } from '../../../models/brand.model';
import { BrandService } from '../../../core/services/brand.service';
import { Resource } from '../../../shared/workflow';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
@Component({imports:[RouterLink,SkeletonLoaderComponent,EmptyStateComponent,ErrorMessageComponent],template:`
<div class="wrap page"><header class="page-head"><h1>Browse brands</h1><p>Explore the fictional producers in the Winestore catalogue.</p></header>
@if(brands.busy()){<ws-skeleton/>}@else if(brands.error()){<ws-error [message]="brands.error()" />}
@else {<div class="metric-grid">@for(brand of brands.data() ?? [];track brand._id){<a class="panel stack" [routerLink]="['/brands',brand.slug]"><strong>{{brand.name}}</strong><small>{{brand.productCount ?? 0}} beverages</small></a>}
@empty {<ws-empty title="No brands available" />}</div>}</div>`})
export class BrandIndexComponent {readonly brands=new Resource<Brand[]>();constructor(){this.brands.load(inject(BrandService).list());}}
