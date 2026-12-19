import { Component,computed,inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from '@angular/cdk/dialog';
import { combineLatest } from 'rxjs';
import { AdminService,AdminRecord } from '../../core/services/admin.service';
import { IdempotencyService } from '../../core/services/idempotency.service';
import { Page,Query } from '../../models/api-response.model';
import { Action,Resource } from '../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../shared/components/record-form/record-form.component';
import { RecordViewComponent,words } from '../../shared/components/record-view/record-view.component';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import { ErrorMessageComponent } from '../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { confirmWith } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { AdminAction,adminAreas } from './admin-records';
import { AdminAiComponent } from './ai/admin-ai.component';

export function downloadCsv(blob:Blob,name:string) {
  const url=URL.createObjectURL(blob);const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
@Component({imports:[RouterLink,RecordFormComponent,RecordViewComponent,DataTableComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent,AdminAiComponent],templateUrl:'./admin-records.component.html'})
export class AdminRecordsComponent {
  private readonly service=inject(AdminService);private readonly keys=inject(IdempotencyService);private readonly dialog=inject(Dialog);
  readonly area=signal('customers');readonly id=signal('');readonly historyName=signal('');
  readonly config=computed(()=>adminAreas[this.area()]);
  readonly list=new Resource<Page<AdminRecord>>();readonly detail=new Resource<AdminRecord>();readonly summary=new Resource<AdminRecord>();
  readonly history=new Resource<Page<AdminRecord>>();readonly action=new Action();
  readonly selected=signal<AdminAction|null>(null);readonly historyPages=['orders','reviews','support'];
  readonly words=words;
  private query:Query={};
  constructor(){
    const route=inject(ActivatedRoute);
    combineLatest([route.data,route.paramMap]).pipe(takeUntilDestroyed()).subscribe(([data,params])=>{
      this.area.set(String(data['area']));this.id.set(params.get('id') ?? '');this.historyName.set(params.get('history') ?? '');
      this.query={};this.selected.set(null);this.action.error.set('');this.load();
    });
  }
  load(page=1){
    const prefix=this.config().path;
    if(this.id()){
      this.detail.load(this.service.get(prefix+'/'+this.id()),true);
      if(this.historyName())this.historyPage(1);
    }else{
      this.list.load(this.service.get<Page<AdminRecord>>(prefix,{...this.query,page}),true);
      if(this.config().summary)this.summary.load(this.service.get(prefix+'/summary',this.query),true);
    }
  }
  historyPage(page:number){this.history.load(this.service.get<Page<AdminRecord>>('/users/'+this.id()+'/'+this.historyName(),{page}),true);}
  adminHistoryColumns(){return adminAreas[this.historyName()]?.columns ?? [];}
  filters():readonly Field[]{return this.config().filters;}
  filter(values:FormValues){this.query=values;this.load();}
  choices(row:AdminRecord){return this.config().actions?.(row) ?? [];}
  heading(row:AdminRecord){return String(row['fullName'] ?? row['orderId'] ?? row['paymentId'] ?? row['ticketNumber'] ?? row['title'] ?? row['action'] ?? 'Details');}
  record(row:AdminRecord){
    const {replies,moderationHistory,events,refunds,statusHistory,items,...rest}=row;
    return rest;
  }
  relatedRows(row:AdminRecord,key:string){return Array.isArray(row[key])?row[key] as AdminRecord[]:[];}
  exports(){this.action.send(this.service.csv('/auditlogs/export',this.query),blob=>downloadCsv(blob,'winestore-audit.csv'));}
  async mutate(config:AdminAction,values:FormValues){
    if(config.confirm && !await confirmWith(this.dialog,config.label+'?'))return;
    const body=Object.fromEntries(Object.entries(values).filter(([,value])=>value!=='' && value!=null));
    const path=this.config().path+'/'+this.id()+'/'+config.action;
    const after=()=>{this.selected.set(null);this.load();};
    if(config.key)this.action.run(()=>this.keys.run(path,body,key=>this.service.write(config.method,path,body,key)),after,'Update recorded.');
    else this.action.send(this.service.write(config.method,path,body),after,'Update recorded.');
  }
}
