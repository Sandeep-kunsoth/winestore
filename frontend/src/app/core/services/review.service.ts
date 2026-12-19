import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Review } from '../../models/review.model';
import { Page } from '../../models/api-response.model';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
export type ReviewDraft = Pick<Review,'rating'|'title'|'comment'>;
@Injectable({providedIn:'root'})
export class ReviewService {
  private readonly api = inject(ApiService);
  publicList(id:string,page = 1) { return this.api.get<Page<Review>>(endpointId(e.products,id)+'/reviews',{page}); }
  mine(page = 1) { return this.api.get<Page<Review>>(e.users+'/reviews',{page},true); }
  create(id:string,body:ReviewDraft) { return this.api.data<Review>('POST',endpointId(e.products,id)+'/reviews',body); }
  update(id:string,body:ReviewDraft) { return this.api.data<Review>('PATCH',endpointId(e.reviews,id),body); }
  remove(id:string) { return this.api.data<Review>('DELETE',endpointId(e.reviews,id)); }
}
