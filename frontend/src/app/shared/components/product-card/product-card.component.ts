import { Component, inject, input } from '@angular/core';
import { Router,RouterLink } from '@angular/router';
import { LucideAngularModule, Heart, Plus, Minus } from 'lucide-angular';
import { Product } from '../../../models/product.model';
import { imageUrl,productPlaceholder } from '../../../core/services/api.service';
import { PricePipe } from '../../pipes/price.pipe';
import { StockBadgeComponent } from '../stock-badge/stock-badge.component';
import { RatingStarsComponent } from '../rating-stars/rating-stars.component';
import { AuthService } from '../../../core/services/auth.service';
import { CartService } from '../../../core/services/cart.service';
import { WishlistService } from '../../../core/services/wishlist.service';
import { ToastService } from '../toast/toast.component';
import { Action } from '../../workflow';
import { DemoLabelComponent } from './demo-label.component';

export class ProductActions {
  readonly auth=inject(AuthService);
  readonly wishlist=inject(WishlistService);
  readonly cart=inject(CartService);
  private readonly router=inject(Router);
  private readonly toast=inject(ToastService);
  readonly action=new Action();
  private allowed(path:string) {
    if (this.auth.user()?.role==='customer') return true;
    if (!this.auth.user()) void this.router.navigate(['/auth/login'],{queryParams:{returnUrl:path}});
    else this.toast.show('A customer account is required for this action.',true);
    return false;
  }
  saved(id:string) { return this.wishlist.state()?.items.some(item=>item._id===id) ?? false; }
  save(product:Product,path='/products/'+product._id) {
    if (!this.allowed(path)) return;
    const removing=this.saved(product._id);
    this.action.send(removing?this.wishlist.remove(product._id):this.wishlist.add(product._id),undefined,removing?'Removed from wishlist.':'Saved to wishlist.');
  }
  add(product:Product,quantity=1,path='/products/'+product._id) {
    if (!product.stock.inStock || !this.allowed(path)) return;
    this.setQty(product,quantity,path);
  }
  qty(id:string) { return this.cart.state()?.items.find(item=>item.product?._id===id)?.quantity ?? 0; }
  underageFor(product:Product) {
    if (product.classification!=='alcoholic') return false;
    const dob=this.auth.user()?.dateOfBirth;
    if (!dob) return false;
    const birth=new Date(dob), now=new Date();
    if (Number.isNaN(birth.getTime())) return false;
    let age=now.getFullYear()-birth.getFullYear();
    const months=now.getMonth()-birth.getMonth();
    if (months<0 || (months===0 && now.getDate()<birth.getDate())) age--;
    return age>=0 && age<18;
  }
  setQty(product:Product,quantity:number,path='/products/'+product._id) {
    if (!this.allowed(path)) return;
    const capped=Math.max(0,Math.min(Math.trunc(quantity),product.stock.availableStock));
    const item=this.cart.state()?.items.find(entry=>entry.product?._id===product._id);
    const educational=this.underageFor(product);
    if (capped===0) {
      if (item) this.action.send(this.cart.remove(item._id),undefined,'Removed from cart.');
      return;
    }
    if (item) this.action.send(this.cart.quantity(item._id,capped),undefined,educational?'Educational note: alcohol is restricted to adults aged 18+. This demonstration order is simulated only.':undefined);
    else this.action.send(this.cart.add(product._id,capped),undefined,educational?'Educational note: alcohol is restricted to adults aged 18+. This demonstration order is simulated only.':'Added to cart.');
  }
}
@Component({selector:'ws-product-card',imports:[RouterLink,LucideAngularModule,PricePipe,StockBadgeComponent,RatingStarsComponent,DemoLabelComponent],template:`
<article class="product-card">
  <div class="product-media">
    <a [routerLink]="['/products',product()._id]" [attr.aria-label]="product().name">
      @if(product().imageStatus==='omitted'){<ws-demo-label [product]="product()" />}
      @else{<img [src]="imageUrl(product().images[0])" [alt]="product().name" loading="lazy" (error)="fallback($event)">}
    </a>
    <button type="button" class="icon-button card-heart" [class.saved]="actions.saved(product()._id)" [attr.aria-pressed]="actions.saved(product()._id)"
      [attr.aria-label]="'Wishlist '+product().name" [disabled]="actions.action.busy()" (click)="actions.save(product(),router.url)"><lucide-icon [img]="heart" [size]="18" /></button>
  </div>
  <div class="product-info">
    <p class="product-meta">{{product().category.name}} / {{product().subcategory.name}} <span aria-hidden="true">·</span> {{product().volumeMl}} mL</p>
    <a class="product-name" [routerLink]="['/products',product()._id]">{{product().name}}</a>
    <small>{{product().brand.name}}</small>
    <ws-rating [rating]="product().averageRating" [count]="product().reviewCount" />
    <div class="between product-price"><div><strong>{{product().pricePaise | inr}}</strong><br><ws-stock [stock]="product().stock" /></div></div>
    @if(actions.qty(product()._id)===0){
      <button class="button add-cart-btn" type="button" [disabled]="!product().stock.inStock || actions.action.busy()" (click)="actions.setQty(product(),1,router.url)">Add to Cart</button>
    }@else{
      <div class="qty-stepper" role="group" [attr.aria-label]="'Quantity for '+product().name">
        <button type="button" class="icon-button" [attr.aria-label]="'Decrease quantity of '+product().name" [disabled]="actions.action.busy()" (click)="actions.setQty(product(),actions.qty(product()._id)-1,router.url)"><lucide-icon [img]="minus" [size]="16" /></button>
        <span aria-live="polite">{{actions.qty(product()._id)}}</span>
        <button type="button" class="icon-button" [attr.aria-label]="'Increase quantity of '+product().name" [disabled]="actions.action.busy() || actions.qty(product()._id)>=product().stock.availableStock" (click)="actions.setQty(product(),actions.qty(product()._id)+1,router.url)"><lucide-icon [img]="plus" [size]="16" /></button>
      </div>
    }
    @if(actions.action.error()){<p class="field-error" role="alert">{{actions.action.error()}}</p>}
  </div>
</article>`})
export class ProductCardComponent {
  readonly product=input.required<Product>();
  readonly router=inject(Router);
  readonly actions=new ProductActions();
  readonly heart=Heart; readonly plus=Plus; readonly minus=Minus; readonly imageUrl=imageUrl;
  fallback(event:Event) {
    const image=event.target as HTMLImageElement;
    if (!image.src.endsWith(productPlaceholder)) image.src=imageUrl(productPlaceholder);
  }
}
