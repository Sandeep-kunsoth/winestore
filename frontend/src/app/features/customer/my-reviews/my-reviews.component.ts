import { Component,inject,signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { ReviewService } from '../../../core/services/review.service';
import { Review } from '../../../models/review.model';
import { Page } from '../../../models/api-response.model';
import { Action,Resource } from '../../../shared/workflow';
import { FormValues,RecordFormComponent } from '../../../shared/components/record-form/record-form.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { RatingStarsComponent } from '../../../shared/components/rating-stars/rating-stars.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { confirmWith } from '../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { reviewDraft,reviewFields } from '../../products/product-reviews/review-fields';
@Component({imports:[RouterLink,RecordFormComponent,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent,RatingStarsComponent,PaginationComponent],template:`
<h1>My reviews</h1><ws-error [message]="resource.error() || action.error()" />
@if(resource.busy()){<ws-skeleton />}
<div class="stack">@for(review of resource.data()?.items ?? [];track review._id){
<article class="panel stack"><div class="between"><h3>{{review.title || 'Product review'}}</h3><span class="stock">{{review.moderationStatus}}</span></div>
<ws-rating [rating]="review.rating" [count]="1" /><p>{{review.comment}}</p>
@if(editing()===review._id){<ws-record-form [fields]="fields" [values]="values()" [busy]="action.busy()" (submitted)="save(review._id,$event)" />}
<div class="actions"><a [routerLink]="['/products',review.product]">View product</a><button class="button text" (click)="edit(review)" [disabled]="action.busy()">Edit review</button>
<button class="button text" (click)="remove(review._id)" [disabled]="action.busy()">Delete review</button></div></article>
}@empty{@if(!resource.busy() && !resource.error()){<ws-empty title="No reviews yet" />}}</div>
<ws-pagination [page]="resource.data()?.pagination ?? null" (change)="load($event)" />`})
export class MyReviewsComponent {
  private readonly service=inject(ReviewService);private readonly dialog=inject(Dialog);
  readonly resource=new Resource<Page<Review>>();readonly action=new Action();
  readonly fields=reviewFields;readonly editing=signal('');readonly values=signal<FormValues>({});
  private page=1;
  constructor(){this.load();}
  load(page=this.page){this.page=page;this.resource.load(this.service.mine(page));}
  edit(review:Review){this.editing.set(this.editing()===review._id?'':review._id);this.values.set({rating:review.rating,title:review.title ?? '',comment:review.comment ?? ''});}
  save(id:string,values:FormValues){this.action.send(this.service.update(id,reviewDraft(values)),()=>{this.editing.set('');this.load();},'Review updated.');}
  async remove(id:string){if(await confirmWith(this.dialog,'Withdraw this review?'))this.action.send(this.service.remove(id),()=>this.load(this.resource.data()?.items.length===1 && this.page>1?this.page-1:this.page),'Review withdrawn.');}
}
