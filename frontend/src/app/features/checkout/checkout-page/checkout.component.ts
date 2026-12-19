import { Component,inject,signal } from '@angular/core';
import { Router,RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AgeVerificationService } from '../../../core/services/age-verification.service';
import { AddressService } from '../../../core/services/address.service';
import { OrderService } from '../../../core/services/order.service';
import { CartService } from '../../../core/services/cart.service';
import { IdempotencyService } from '../../../core/services/idempotency.service';
import { Address } from '../../../models/address.model';
import { Preview,CheckoutOutcome,OrderLine } from '../../../models/order.model';
import { Action,Resource } from '../../../shared/workflow';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
@Component({imports:[RouterLink,PricePipe,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent],template:`
<div class="wrap page">
  <header class="page-head"><p class="eyebrow">Academic simulation</p><h1>Simulated demonstration checkout</h1><p>This is a simulated order for academic demonstration only — no real payment, sale or delivery takes place. Choose a saved delivery address to preview your order.</p></header>
  <div class="cart-layout">
    <section class="panel stack"><h2>Delivery address</h2>
      <ws-error [message]="addresses.error() || action.error()" />
      @if(addresses.busy()){<ws-skeleton [slots]="[0]" />}
      @else if(addresses.data()?.length){
        <label>Saved delivery address<select aria-label="Saved delivery address" [value]="addressId()" (change)="choose($event)" [disabled]="action.busy()">
          <option value="">Select a delivery address</option>@for(address of addresses.data() ?? [];track address._id){<option [value]="address._id">{{address.recipientName}} · {{address.city}}, {{address.state}}</option>}
        </select></label>
        <div><button class="button" [disabled]="!addressId() || action.busy() || disabled()" (click)="check()">Preview simulated order</button></div>
      } @else if(!addresses.error()) {
        <ws-empty title="No saved addresses"><a routerLink="/account/addresses">Manage saved addresses</a></ws-empty>
      }
      @if(disabled()){<p class="notice" role="status">Demonstration checkout is disabled on this server.</p>}
      @else if(!preview()){<p class="notice">Select a delivery address to preview your simulated demonstration order. No real payment or delivery is involved.</p>}
      <a routerLink="/cart">Back to cart</a>
    </section>
    <aside class="panel stack"><h2>Simulated order summary</h2>
    @if(preview();as info){
      <p class="stock" role="status">Simulated demonstration order — no real payment or delivery.</p>
      @if(info.educationalNotice){<p class="notice" role="status">Educational note: alcoholic beverages are restricted to adults aged 18+ in real transactions. This simulated demonstration order does not involve any real sale or delivery.</p>}
      @for(line of info.items;track line.product){<div class="between"><span>{{line.name}} × {{line.quantity}}</span><span>{{line.unitPricePaise | inr}} each · {{line.lineTotalPaise | inr}}</span></div>
        <div class="qty-stepper" role="group" [attr.aria-label]="'Quantity for '+line.name">
          <button type="button" class="icon-button" [attr.aria-label]="'Decrease quantity of '+line.name" [disabled]="action.busy()" (click)="adjust(line,cartQty(line.product)-1)">−</button>
          <span aria-live="polite">{{cartQty(line.product)}}</span>
          <button type="button" class="icon-button" [attr.aria-label]="'Increase quantity of '+line.name" [disabled]="action.busy()" (click)="adjust(line,cartQty(line.product)+1)">+</button>
        </div>}
      <div class="between"><span>Subtotal</span><strong>{{info.subtotalPaise | inr}}</strong></div>
      <div class="between"><span>Simulated delivery amount</span><strong>{{info.deliveryChargePaise | inr}}</strong></div>
      <div class="between"><span>Simulated total</span><strong>{{info.totalPaise | inr}}</strong></div>
      <label>Simulated payment outcome<select [value]="outcome()" (change)="setOutcome($event)" [disabled]="action.busy()"><option value="success">Success</option><option value="failure">Failure</option><option value="pending">Pending</option></select></label>
      <button class="button" [disabled]="action.busy()" (click)="place()">Confirm simulated order</button>
    }@else{<ws-empty title="Awaiting order preview" />}
    </aside>
  </div>
</div>`})
export class CheckoutComponent {
  private readonly age=inject(AgeVerificationService);private readonly orders=inject(OrderService);private readonly cart=inject(CartService);
  private readonly keys=inject(IdempotencyService);private readonly router=inject(Router);
  readonly addresses=new Resource<Address[]>();readonly action=new Action();readonly disabled=signal(false);
  readonly addressId=signal('');readonly outcome=signal<CheckoutOutcome>('success');readonly preview=signal<Preview|null>(null);
  constructor(){this.addresses.load(inject(AddressService).list());}
  choose(event:Event){this.addressId.set((event.target as HTMLSelectElement).value);this.preview.set(null);this.action.error.set('');}
  setOutcome(event:Event){this.outcome.set((event.target as HTMLSelectElement).value as CheckoutOutcome);}
  check(){
    this.preview.set(null);
    this.action.run(async()=>{
      try{return await firstValueFrom(this.age.check(this.addressId()));}
      catch(error){if(this.age.disabled(error))this.disabled.set(true);throw error;}
    },preview=>this.preview.set(preview));
  }
  cartQty(productId:string){return this.cart.state()?.items.find(item=>item.product?._id===productId)?.quantity ?? 0;}
  async adjust(line:OrderLine,quantity:number){
    const item=this.cart.state()?.items.find(entry=>entry.product?._id===line.product);
    if(!item) return;
    try{
      if(quantity<=0) await firstValueFrom(this.cart.remove(item._id));
      else await firstValueFrom(this.cart.quantity(item._id,quantity));
    }catch{ /* refresh preview below to show server state */ }
    this.check();
  }
  place(){
    if(!this.preview())return;
    const addressId=this.addressId();const outcome=this.outcome();
    this.action.run(async()=>{
      try{return await this.keys.run('demo-order',{addressId,outcome},key=>this.orders.place(addressId,outcome,key));}
      catch(error){if(this.age.disabled(error)){this.disabled.set(true);this.preview.set(null);}throw error;}
    },order=>{
      this.cart.get().subscribe({error:()=>undefined});
      void this.router.navigate(['/orders',order._id,'confirmation']);
    },'Demonstration order recorded.');
  }
}
