import { Component,inject,input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../../../core/services/notification.service';
import { Action,Resource } from '../../workflow';
import { Notification } from '../../../models/notification.model';
import { Page } from '../../../models/api-response.model';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { ErrorMessageComponent } from '../error-message/error-message.component';
import { SkeletonLoaderComponent } from '../skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../pagination/pagination.component';
@Component({selector:'ws-notifications',imports:[RouterLink,DateFormatPipe,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent],template:`
<div class="stack"><div class="between"><strong>{{service.unread()}} unread</strong>
<button class="button secondary" [disabled]="action.busy() || !service.unread()" (click)="all()">Mark all as read</button></div>
<ws-error [message]="entries.error() || action.error()" />
@if(entries.busy()){<ws-skeleton [slots]="[0]" />}
@for(item of entries.data()?.items ?? [];track item._id){
  <article class="panel stack">
    <div><strong>{{item.title}} @if(!item.readAt){<span class="stock"> · Unread</span>}</strong><br><small>{{item.createdAt | dateFormat}}</small></div>
    <p>{{item.message}}</p><div class="actions">
    @if(!item.readAt){<button class="button text" (click)="read(item._id)" [disabled]="action.busy()">Mark as read</button>}
    <button class="button text" (click)="dismiss(item._id)" [disabled]="action.busy()">Dismiss</button></div>
  </article>
} @empty { @if(!entries.busy() && !entries.error()){<ws-empty title="You’re all caught up" />} }
@if (compact()) {<a [routerLink]="fullLink()">View all notifications</a>}
@else {<ws-pagination [page]="entries.data()?.pagination ?? null" (change)="load($event)" />}
</div>`})
export class NotificationPanelComponent {
  readonly compact=input(false);
  readonly fullLink=input('/account/notifications');
  readonly service=inject(NotificationService);
  readonly entries=new Resource<Page<Notification>>();
  readonly action=new Action();
  private page=1;
  ngOnInit(){ this.load(); }
  load(page=this.page) { this.page=page; this.entries.load(this.service.list(page,this.compact()?4:20)); }
  private reload() {
    const page=this.entries.data();
    this.load(page?.items.length===1 && this.page>1 ? this.page-1 : this.page);
    this.service.count().subscribe({error:()=>undefined});
  }
  read(id:string) { this.action.send(this.service.read(id),()=>this.reload()); }
  dismiss(id:string) { this.action.send(this.service.dismiss(id),()=>this.reload()); }
  all() { this.action.send(this.service.readAll(),()=>this.reload()); }
}
