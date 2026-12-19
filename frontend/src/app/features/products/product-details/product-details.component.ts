import { Component,DestroyRef, inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged,map,tap } from 'rxjs';
import { ProductService } from '../../../core/services/product.service';
import { UserService } from '../../../core/services/user.service';
import { ReviewService } from '../../../core/services/review.service';
import { SettingsService } from '../../../core/services/settings.service';
import { imageUrl,productPlaceholder } from '../../../core/services/api.service';
import { Product } from '../../../models/product.model';
import { Review } from '../../../models/review.model';
import { Page } from '../../../models/api-response.model';
import { Action,Resource } from '../../../shared/workflow';
import { ProductActions } from '../../../shared/components/product-card/product-card.component';
import { DemoLabelComponent } from '../../../shared/components/product-card/demo-label.component';
import { ProductGridComponent } from '../../../shared/components/product-grid/product-grid.component';

import { StockBadgeComponent } from '../../../shared/components/stock-badge/stock-badge.component';
import { RatingStarsComponent } from '../../../shared/components/rating-stars/rating-stars.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { BreadcrumbComponent } from '../../../shared/components/breadcrumb/breadcrumb.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { AgeVerificationComponent } from '../../../shared/components/age-verification/age-verification.component';
import { FormValues,RecordFormComponent } from '../../../shared/components/record-form/record-form.component';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { DateFormatPipe } from '../../../shared/pipes/date-format.pipe';
import { reviewDraft,reviewFields } from '../product-reviews/review-fields';
@Component({imports:[RouterLink,ProductGridComponent,StockBadgeComponent,RatingStarsComponent,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent,BreadcrumbComponent,PaginationComponent,AgeVerificationComponent,RecordFormComponent,PricePipe,DateFormatPipe,DemoLabelComponent],templateUrl:'./product-details.component.html'})
export class ProductDetailsComponent {
  private readonly products=inject(ProductService);
  private readonly users=inject(UserService);
  private readonly reviewService=inject(ReviewService);
  private readonly destroy=inject(DestroyRef);
  readonly product=new Resource<Product>(); readonly related=new Resource<Page<Product>>(); readonly reviews=new Resource<Page<Review>>();
  readonly actions=new ProductActions(); readonly reviewAction=new Action();
  readonly reviewsEnabled=signal(true);
  readonly selected=signal(0); readonly quantity=signal(1); readonly id=signal('');
  readonly reviewFields=reviewFields; readonly imageUrl=imageUrl;
  private recorded='';
  constructor() {
    inject(SettingsService).publicSettings.pipe(takeUntilDestroyed()).subscribe({next:settings=>this.reviewsEnabled.set(settings.featureFlags.reviewsEnabled),error:()=>undefined});
    inject(ActivatedRoute).paramMap.pipe(map(params=>params.get('id') ?? ''),distinctUntilChanged(),takeUntilDestroyed()).subscribe(id=>{
      this.id.set(id);this.selected.set(0);this.quantity.set(1);
      this.load();this.related.load(this.products.related(id),true);this.reviewPage(1);
    });
  }
  load(){this.product.load(this.products.get(this.id()).pipe(tap(product=>{
    if(this.recorded===product._id) return;
    this.recorded=product._id;
    this.users.record(product,this.actions.auth.user()?.role==='customer')?.pipe(takeUntilDestroyed(this.destroy)).subscribe({error:()=>undefined});
  })),true);}
  reviewPage(page:number) { this.reviews.load(this.reviewService.publicList(this.id(),page),true); }
  submit(values:FormValues){this.reviewAction.send(this.reviewService.create(this.id(),reviewDraft(values)),()=>{this.reviewPage(1);this.load();},'Review submitted. Check My reviews for moderation status.');}
  fallback(event:Event){const img=event.target as HTMLImageElement;if(!img.src.endsWith(productPlaceholder))img.src=imageUrl(productPlaceholder);}
}
