import { Component,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { WishlistService } from '../../core/services/wishlist.service';
import { Wishlist } from '../../models/wishlist.model';
import { Action,Resource } from '../../shared/workflow';
import { ProductCardComponent } from '../../shared/components/product-card/product-card.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../shared/components/error-message/error-message.component';
import { confirmWith } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
@Component({imports:[RouterLink,ProductCardComponent,SkeletonLoaderComponent,EmptyStateComponent,ErrorMessageComponent],templateUrl:'./wishlist.component.html'})
export class WishlistComponent {
  readonly service=inject(WishlistService);private readonly dialog=inject(Dialog);
  readonly resource=new Resource<Wishlist>();readonly action=new Action();
  constructor(){this.resource.load(this.service.get());}
  async remove(id?:string){if(id || await confirmWith(this.dialog,'Clear your wishlist?'))this.action.send(this.service.remove(id),undefined,id?'Item removed.':'Wishlist cleared.');}
}
