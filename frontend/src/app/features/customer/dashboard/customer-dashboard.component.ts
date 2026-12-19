import { Component,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserService } from '../../../core/services/user.service';
import { Resource } from '../../../shared/workflow';
import { CustomerDashboard } from '../../../models/user.model';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { ProductGridComponent } from '../../../shared/components/product-grid/product-grid.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
@Component({imports:[RouterLink,ProductGridComponent,ErrorMessageComponent,EmptyStateComponent,SkeletonLoaderComponent,PricePipe],template:`
<header class="page-head"><p class="eyebrow">My account</p><h1>Overview</h1></header>
<ws-error [message]="resource.error()"><button class="button text" (click)="load()">Try again</button></ws-error>
@if(resource.busy()){<ws-skeleton />}
@if(resource.data();as info){
  <div class="stack"><h2>Welcome, {{info.profile.fullName}}</h2>
  <div class="metric-grid">
    <a class="metric" routerLink="/cart"><strong>{{info.cartItemCount}}</strong>Cart items</a>
    <a class="metric" routerLink="/wishlist"><strong>{{info.wishlistCount}}</strong>Saved products</a>
    <a class="metric" routerLink="/account/addresses"><strong>{{info.addresses.length}}</strong>Saved addresses</a>
    <a class="metric" routerLink="/account/notifications"><strong>{{info.unreadNotifications}}</strong>Unread notifications</a>
    <a class="metric" routerLink="/orders"><strong>{{sum(info.orderStatusSummary)}}</strong>Demo orders</a>
    <a class="metric" routerLink="/account/support"><strong>{{sum(info.supportTicketSummary)}}</strong>Support tickets</a>
  </div>
  <div class="panel stack"><div class="between"><h2>Recent demo orders</h2><a routerLink="/orders">View orders</a></div>
  @for(order of info.recentOrders;track order._id){<a [routerLink]="['/orders',order._id]">{{order.orderId}} · {{order.status}} · {{order.totalPaise | inr}}</a>}
  @empty{<ws-empty title="No demonstration orders yet" />}</div>
  @if(info.recentlyViewed.length){<h2>Recently viewed</h2><ws-product-grid [products]="info.recentlyViewed.slice(0,4)"/>}
  </div>
}`})
export class CustomerDashboardComponent {
  private readonly users=inject(UserService); readonly resource=new Resource<CustomerDashboard>();
  constructor(){this.load();} load(){this.resource.load(this.users.dashboard());}
  sum(statuses:Record<string,number>){return Object.values(statuses).reduce((a,b)=>a+b,0);}
}
