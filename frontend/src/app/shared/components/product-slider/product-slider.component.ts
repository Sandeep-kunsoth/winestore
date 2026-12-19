import { Component,ElementRef,input,viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ArrowLeft, ArrowRight } from 'lucide-angular';
import { Product } from '../../../models/product.model';
import { ProductCardComponent } from '../product-card/product-card.component';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
@Component({selector:'ws-product-slider',imports:[RouterLink,LucideAngularModule,ProductCardComponent,EmptyStateComponent],template:`
<div class="between section-head"><h2>{{heading()}}</h2><div class="actions">
@if(link()){<a [routerLink]="link()" [queryParams]="query()">View collection <span aria-hidden="true">↗</span></a>}
@if(products().length>1){<button class="icon-button" type="button" aria-label="Scroll to previous products" (click)="move(-1)"><lucide-icon [img]="previous" [size]="17" /></button>
<button class="icon-button" type="button" aria-label="Scroll to more products" (click)="move(1)"><lucide-icon [img]="next" [size]="17" /></button>}
</div></div>
<ng-content />
@if(products().length){<div class="product-slider" #rail>@for(product of products();track product._id){<ws-product-card [product]="product" />}</div>}
@else {<ws-empty title="No products in this section yet" />}`})
export class ProductSliderComponent {
  heading=input.required<string>(); products=input.required<Product[]>(); link=input(''); query=input<Record<string,string>>({});
  readonly previous=ArrowLeft; readonly next=ArrowRight;
  private readonly rail=viewChild<ElementRef<HTMLElement>>('rail');
  move(direction:number) { const rail=this.rail()?.nativeElement; if(rail) rail.scrollBy({left:rail.clientWidth*.8*direction,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}); }
}
