import { Component,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OrderService } from '../../../core/services/order.service';
import { Order } from '../../../models/order.model';
import { Page } from '../../../models/api-response.model';
import { Resource } from '../../../shared/workflow';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { DateFormatPipe } from '../../../shared/pipes/date-format.pipe';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
@Component({imports:[RouterLink,PricePipe,DateFormatPipe,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent],template:`
<div class="wrap page"><header class="page-head"><p class="eyebrow">Academic simulation</p><h1>Demonstration orders</h1><p>Order and payment statuses describe simulated activity.</p></header>
<ws-error [message]="resource.error()" />
@if(resource.busy()){<ws-skeleton />}
<div class="stack">@for(order of resource.data()?.items ?? [];track order._id){
<article class="panel between"><div><a [routerLink]="['/orders',order._id]">{{order.orderId}}</a><br><small>{{order.createdAt | dateFormat}}</small></div>
<span>{{order.status}} · {{order.paymentStatus}}</span><strong>{{order.totalPaise | inr}}</strong></article>
}@empty{@if(!resource.busy() && !resource.error()){<ws-empty title="No demonstration orders yet"><a routerLink="/cart">View demo cart</a></ws-empty>}}</div>
<ws-pagination [page]="resource.data()?.pagination ?? null" (change)="load($event)" /></div>`})
export class OrderHistoryComponent {
  private readonly orders=inject(OrderService);readonly resource=new Resource<Page<Order>>();
  constructor(){this.load();}
  load(page=1){this.resource.load(this.orders.list(page));}
}
