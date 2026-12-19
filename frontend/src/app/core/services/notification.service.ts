import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { Page } from '../../models/api-response.model';
import { Notification } from '../../models/notification.model';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
import { tap } from 'rxjs';
@Injectable({providedIn:'root'})
export class NotificationService {
  private readonly api = inject(ApiService);
  readonly unread = signal(0);
  list(page=1,limit=20) { return this.api.get<Page<Notification>>(e.notifications,{page,limit},true); }
  count() { return this.api.get<{count:number}>(e.notifications+'/unread-count',{},true).pipe(tap(({count}) => this.unread.set(count))); }
  read(id:string) { return this.api.data<Notification>('PATCH',endpointId(e.notifications,id)+'/read'); }
  readAll() { return this.api.data<{updated:number}>('PATCH',e.notifications+'/read-all'); }
  dismiss(id:string) { return this.api.data<null>('DELETE',endpointId(e.notifications,id)); }
}
