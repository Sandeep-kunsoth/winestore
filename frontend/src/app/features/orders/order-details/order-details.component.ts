import { Component,inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from '@angular/cdk/dialog';
import { OrderService } from '../../../core/services/order.service';
import { PaymentService } from '../../../core/services/payment.service';
import { IdempotencyService } from '../../../core/services/idempotency.service';
import { Order } from '../../../models/order.model';
import { Payment } from '../../../models/payment.model';
import { Action,Resource } from '../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../shared/components/record-form/record-form.component';
import { RecordViewComponent } from '../../../shared/components/record-view/record-view.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { confirmWith } from '../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { DateFormatPipe } from '../../../shared/pipes/date-format.pipe';
type Tracking=Pick<Order,'orderId'|'status'|'paymentStatus'|'statusHistory'>;
@Component({imports:[RouterLink,PricePipe,DateFormatPipe,RecordFormComponent,RecordViewComponent,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent],templateUrl:'./order-details.component.html'})
export class OrderDetailsComponent {
  private readonly orders=inject(OrderService);private readonly payments=inject(PaymentService);private readonly keys=inject(IdempotencyService);
  private readonly dialog=inject(Dialog);readonly id=signal('');readonly mode=signal('detail');
  readonly order=new Resource<Order>();readonly payment=new Resource<Payment>();readonly tracking=new Resource<Tracking>();readonly invoice=new Resource<Record<string,unknown>>();
  readonly action=new Action();readonly cancelling=signal(false);
  readonly fields:Field[]=[{key:'reason',label:'Cancellation reason',required:true,maxLength:300}];
  constructor(){
    const route=inject(ActivatedRoute);
    route.paramMap.pipe(takeUntilDestroyed()).subscribe(params=>{this.id.set(params.get('id') ?? '');this.mode.set(String(route.snapshot.data['mode'] ?? 'detail'));this.load();});
  }
  load(){
    const id=this.id();
    if(this.mode()==='tracking')this.tracking.load(this.orders.tracking(id),true);
    else if(this.mode()==='invoice')this.invoice.load(this.orders.invoice(id),true);
    else {this.order.load(this.orders.get(id),true);this.payment.load(this.payments.get(id),true);}
  }
  async cancel(body:FormValues){
    if(!await confirmWith(this.dialog,'Cancel this demonstration order?'))return;
    const reason=String(body['reason']).trim();const id=this.id();
    this.action.run(()=>this.keys.run('cancel:'+id,{reason},key=>this.orders.cancel(id,reason,key)),()=>{this.cancelling.set(false);this.load();},'Demonstration order cancelled.');
  }
}
