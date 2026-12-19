import { Component,input } from '@angular/core';
import { Stock } from '../../../models/product.model';
import { StockStatusPipe } from '../../pipes/stock-status.pipe';
@Component({selector:'ws-stock',imports:[StockStatusPipe],template:'<span class="stock" [class.unavailable]="!stock()?.inStock" [class.low]="stock()?.status === \'low-stock\'">{{stock() | stockStatus}}</span>'})
export class StockBadgeComponent { stock=input<Stock>(); }
