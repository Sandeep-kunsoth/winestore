import { Component,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';
import { CartService } from '../../core/services/cart.service';
import { imageUrl } from '../../core/services/api.service';
import { Cart } from '../../models/cart.model';
import { Action,Resource } from '../../shared/workflow';
import { confirmWith } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { QuantitySelectorComponent } from '../../shared/components/quantity-selector/quantity-selector.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../shared/components/error-message/error-message.component';
import { StockBadgeComponent } from '../../shared/components/stock-badge/stock-badge.component';
import { PricePipe } from '../../shared/pipes/price.pipe';
@Component({imports:[RouterLink,QuantitySelectorComponent,SkeletonLoaderComponent,EmptyStateComponent,ErrorMessageComponent,StockBadgeComponent,PricePipe],templateUrl:'./cart.component.html'})
export class CartComponent {
  readonly cart=inject(CartService); private readonly dialog=inject(Dialog);
  readonly resource=new Resource<Cart>(); readonly action=new Action(); readonly imageUrl=imageUrl;
  constructor(){this.load();}
  load(){this.resource.load(this.cart.get());}
  quantity(id:string,quantity:number){this.action.send(this.cart.quantity(id,quantity),undefined,'Quantity updated.');}
  async remove(id?:string){
    if(!await confirmWith(this.dialog,id?'Remove this item from your cart?':'Clear all items from the demo cart?'))return;
    await this.action.run(()=>firstValueFrom(this.cart.remove(id)),undefined,id?'Item removed.':'Cart cleared.');
  }
}
