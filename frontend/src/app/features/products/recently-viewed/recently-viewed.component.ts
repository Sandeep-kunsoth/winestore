import { Component,computed,effect,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { UserService } from '../../../core/services/user.service';
import { Product } from '../../../models/product.model';
import { Action,Resource } from '../../../shared/workflow';
import { ProductGridComponent } from '../../../shared/components/product-grid/product-grid.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
@Component({imports:[RouterLink,ProductGridComponent,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent],template:`
<div class="wrap page"><div class="between page-head"><h1>Recently viewed</h1>
@if(items().length){<button class="button secondary" [disabled]="action.busy()" (click)="clear()">Clear browsing history</button>}</div>
<ws-error [message]="action.error() || recent.error()" />
@if(customer() && recent.busy()){<ws-skeleton />}
@else if(items().length){<ws-product-grid [products]="items()" />}
@else{<ws-empty title="No recent products" detail="Products you view will appear here."><a routerLink="/catalog">Browse catalog</a></ws-empty>}</div>`})
export class RecentlyViewedComponent {
  private readonly auth=inject(AuthService); private readonly users=inject(UserService);
  readonly customer=computed(()=>this.auth.user()?.role==='customer');
  readonly recent=new Resource<Product[]>(); readonly action=new Action();
  readonly items=computed(()=>this.customer()?this.recent.data() ?? []:this.users.guestRecent());
  constructor(){effect(()=>{if(this.customer())this.recent.load(this.users.viewed(),true);});}
  clear(){if(this.customer())this.action.send(this.users.clearViews(),items=>this.recent.data.set(items),'Browsing history cleared.');else this.users.guestRecent.set([]);}
}
