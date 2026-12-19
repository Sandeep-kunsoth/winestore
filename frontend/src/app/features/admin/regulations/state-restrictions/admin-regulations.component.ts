import { Component,computed,inject,signal } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { Validators } from '@angular/forms';
import { AdminService,AdminRecord } from '../../../../core/services/admin.service';
import { Page } from '../../../../models/api-response.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { RecordViewComponent } from '../../../../shared/components/record-view/record-view.component';
import { DataTableComponent } from '../../../../shared/components/data-table/data-table.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { confirmWith } from '../../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { asTimestamp,localTimestamp } from '../../banners/banner-list/admin-banners.component';
@Component({imports:[RecordFormComponent,RecordViewComponent,DataTableComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent],template:`
<header class="page-head between"><div><h1>Draft regional rules</h1><p>Manage demonstration drafts. These entries provide no public legal guidance.</p></div><button class="button" (click)="edit()">Add draft</button></header>
<div class="stack"><ws-error [message]="list.error() || action.error()" />
@if(editor()){
  <section class="panel stack"><div class="between"><h2>{{id()?'Edit draft':'New regional draft'}}</h2><button class="button text" (click)="editor.set(false)">Close editor</button></div>
  @if(current();as row){<ws-record [record]="row" />}
  <ws-record-form [fields]="fields()" [values]="values()" [busy]="action.busy()" submitLabel="Save draft" (submitted)="save($event)" /></section>
}
@if(list.busy()){<ws-skeleton />}
@else{<ws-data-table [rows]="list.data()?.items ?? []" [columns]="['state','verified','allowed','minimumAge','effectiveFrom','effectiveUntil']">
<ng-template #rowActions let-row><button class="button text" (click)="edit(row._id)">View or edit draft</button></ng-template>
</ws-data-table>}
<ws-pagination [page]="list.data()?.pagination ?? null" (change)="load($event)" /></div>`})
export class AdminRegulationsComponent {
  private readonly admin=inject(AdminService);private readonly dialog=inject(Dialog);
  readonly list=new Resource<Page<AdminRecord>>();readonly action=new Action();readonly editor=signal(false);
  readonly current=signal<AdminRecord|null>(null);readonly id=signal('');readonly values=signal<FormValues>({});
  readonly fields=computed<Field[]>(()=>[
    ...(!this.id()?[{key:'state',label:'State or territory',required:true,maxLength:80,validators:[Validators.pattern(/^[\p{L}][\p{L} .&'-]+$/u)]}]:[]),
    {key:'allowed',label:'Allowed in draft',type:'checkbox'},{key:'minimumAge',label:'Draft minimum age',type:'number',min:0,max:120},
    {key:'source',label:'Source HTTPS URL',type:'url',maxLength:2048},{key:'notes',label:'Draft notes',type:'textarea',maxLength:1000},
    {key:'effectiveFrom',label:'Effective from (local time)',type:'datetime-local'},{key:'effectiveUntil',label:'Effective until (local time)',type:'datetime-local'},
  ]);
  private page=1;
  constructor(){this.load();}
  load(page=this.page){this.page=page;this.list.load(this.admin.get<Page<AdminRecord>>('/regulations',{page}));}
  edit(id?:string){
    const set=(row:AdminRecord|null)=>{this.id.set(id ?? '');this.current.set(row);this.values.set(Object.fromEntries(this.fields().map(field=>[
      field.key,field.type==='datetime-local'?localTimestamp(row?.[field.key]):(row?.[field.key] ?? (field.type==='checkbox'?false:'')) as string|boolean|number,
    ])));this.editor.set(true);};
    if(id)this.action.send(this.admin.get('/regulations/'+id),set);else set(null);
  }
  async save(values:FormValues){
    const id=this.id();
    if(this.current()?.['verified'] && !await confirmWith(this.dialog,'Save this rule? Changes to eligibility fields clear verification.'))return;
    const body={...values,source:values['source']||null,minimumAge:values['minimumAge']===''?null:values['minimumAge'],
    effectiveFrom:asTimestamp(values['effectiveFrom']),effectiveUntil:asTimestamp(values['effectiveUntil'])};
    this.action.send(this.admin.write(id?'PATCH':'POST',id?'/regulations/'+id:'/regulations',body),()=>{this.editor.set(false);this.load();},'Regional draft saved.');
  }
}
