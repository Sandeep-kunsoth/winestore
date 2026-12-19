import { Component,inject,signal } from '@angular/core';
import { ActivatedRoute,Router,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from '@angular/cdk/dialog';
import { SupportService } from '../../../core/services/support.service';
import { Ticket } from '../../../models/support.model';
import { Page } from '../../../models/api-response.model';
import { Action,Resource } from '../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../shared/components/record-form/record-form.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { confirmWith } from '../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { DateFormatPipe } from '../../../shared/pipes/date-format.pipe';
@Component({imports:[RouterLink,RecordFormComponent,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent,DateFormatPipe],template:`
<h1>Support tickets</h1><ws-error [message]="list.error() || ticket.error() || action.error()" />
@if(id()){
  <p><a routerLink="/account/support">Back to support tickets</a></p>
  @if(ticket.busy()){<ws-skeleton [slots]="[0]" />}
  @if(ticket.data();as info){<article class="panel stack"><div class="between"><h2>{{info.subject}}</h2><strong>{{info.status}}</strong></div>
  <small>{{info.ticketNumber}} · {{info.createdAt | dateFormat}}</small><p>{{info.message}}</p>
  @for(reply of info.replies;track reply._id){<div class="panel"><p>{{reply.message}}</p><small>{{reply.createdAt | dateFormat}}</small></div>}
  @if(info.status!=='closed'){<ws-record-form [fields]="message" [busy]="action.busy()" submitLabel="Send reply" (submitted)="reply($event)" />
    <div><button class="button secondary" [disabled]="action.busy()" (click)="close()">Close ticket</button></div>}</article>}
} @else {
  <div class="stack"><div><button class="button" (click)="creating.set(!creating())">{{creating()?'Close editor':'Start a ticket'}}</button></div>
  @if(creating()){<div class="panel"><ws-record-form [fields]="fields" [busy]="action.busy()" submitLabel="Send ticket" (submitted)="save($event)" /></div>}
  @if(list.busy()){<ws-skeleton />}
  @for(item of list.data()?.items ?? [];track item._id){<article class="panel between"><a [routerLink]="['/account/support',item._id]">{{item.subject}}</a><small>{{item.status}} · {{item.ticketNumber}}</small></article>}
  @empty{@if(!list.busy() && !list.error()){<ws-empty title="No support tickets yet" />}}
  <ws-pagination [page]="list.data()?.pagination ?? null" (change)="load($event)"/></div>
}`})
export class SupportComponent {
  private readonly support=inject(SupportService);private readonly router=inject(Router);private readonly dialog=inject(Dialog);
  readonly id=signal('');readonly creating=signal(false);readonly list=new Resource<Page<Ticket>>();readonly ticket=new Resource<Ticket>();readonly action=new Action();
  readonly message:Field[]=[{key:'message',label:'Message',type:'textarea',required:true,maxLength:4000}];
  readonly fields:Field[]=[{key:'subject',label:'Subject',required:true,maxLength:160},{key:'category',label:'Category',type:'select',required:true,options:['account','order','product','technical','other'].map(value=>({value,label:value}))},...this.message];
  constructor(){inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed()).subscribe(params=>{this.id.set(params.get('id') ?? '');if(this.id())this.detail();else this.load();});}
  load(page=1){this.list.load(this.support.list(page));}
  detail(){this.ticket.load(this.support.get(this.id()),true);}
  save(body:FormValues){this.action.send(this.support.create(body),ticket=>void this.router.navigate(['/account/support',ticket._id]),'Ticket opened.');}
  reply(body:FormValues){this.action.send(this.support.reply(this.id(),String(body['message'])),()=>this.detail(),'Reply added.');}
  async close(){if(await confirmWith(this.dialog,'Close this support ticket?'))this.action.send(this.support.close(this.id()),()=>this.detail(),'Ticket closed.');}
}
