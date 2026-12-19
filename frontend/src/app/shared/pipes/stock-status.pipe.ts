import { Pipe,PipeTransform } from '@angular/core';
import { Stock } from '../../models/product.model';
@Pipe({name:'stockStatus'})
export class StockStatusPipe implements PipeTransform {
  transform(stock:Stock|undefined) { return stock?.inStock ? (stock.status === 'low-stock' ? 'Low stock' : 'In stock') : 'Unavailable'; }
}
