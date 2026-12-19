import { Component,input } from '@angular/core';
import { Product } from '../../../models/product.model';
import { ProductCardComponent } from '../product-card/product-card.component';
@Component({selector:'ws-product-grid',imports:[ProductCardComponent],template:`<div class="product-grid">@for(product of products();track product._id){<ws-product-card [product]="product" />}</div>`})
export class ProductGridComponent { readonly products=input.required<Product[]>(); }
