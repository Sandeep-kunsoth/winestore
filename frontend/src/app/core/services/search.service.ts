import { Injectable, inject } from '@angular/core';
import { Query } from '../../models/api-response.model';
import { ProductService } from './product.service';
@Injectable({providedIn:'root'})
export class SearchService {
  private readonly products = inject(ProductService);
  search(query:Query) { return this.products.list(query, query['q'] ? '/search' : ''); }
  suggestions(q:string) { return this.search({q,limit:5}); }
}
