import { Component,inject,signal } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';
import { AdminService,AdminRecord } from '../../../../core/services/admin.service';
import { imageUrl } from '../../../../core/services/api.service';
import { Page } from '../../../../models/api-response.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { DataTableComponent } from '../../../../shared/components/data-table/data-table.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { ImageUploadComponent,withImages } from '../../../../shared/components/image-upload/image-upload.component';
import { confirmWith } from '../../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { select } from '../../admin-records';
export function localTimestamp(value:unknown){
  if(typeof value!=='string' || !Number.isFinite(Date.parse(value)))return '';
  const date=new Date(value);
  return new Date(date.valueOf()-date.getTimezoneOffset()*60_000).toISOString().slice(0,16);
}
export const asTimestamp=(value:unknown)=>typeof value==='string' && value ? new Date(value).toISOString():null;
@Component({imports:[RecordFormComponent,DataTableComponent,ErrorMessageComponent,SkeletonLoaderComponent,PaginationComponent,ImageUploadComponent],template:`
<header class="page-head between"><div><h1>Homepage banners</h1><p>Manage images, schedules and display order for the public storefront.</p></div><button class="button" (click)="edit()">Add banner</button></header>
<div class="stack"><ws-error [message]="list.error() || action.error()" />
@if(editor()){
  <section class="panel stack"><div class="between"><h2>{{id()?'Edit banner':'Add banner'}}</h2><button class="button text" (click)="editor.set(false)">Close editor</button></div>
  @if(preview()){<img [src]="imageUrl(preview())" alt="Current banner preview" style="max-width:280px;max-height:130px;object-fit:contain">}
  <ws-record-form [fields]="fields" [values]="values()" [busy]="action.busy()" (submitted)="save($event)"><ws-image-upload [limit]="1" label="Banner image" (files)="files.set($event)" /></ws-record-form>
  </section>
}
@if(reordering()){<section class="panel"><h2>Set display order</h2><ws-record-form [fields]="orderFields" [values]="orderValues()" [busy]="action.busy()" submitLabel="Update display order" (submitted)="reorder($event)" /></section>}
@if(list.busy()){<ws-skeleton />}
@else{<ws-data-table label="Homepage banners" [rows]="list.data()?.items ?? []" [columns]="['title','displayPosition','displayOrder','isActive','startsAt','endsAt']">
  <ng-template #rowActions let-row><div class="actions"><button class="button text" (click)="edit(row._id)">Edit</button>
  <button class="button text" [disabled]="action.busy()" (click)="toggle(row)">{{row.isActive?'Deactivate':'Activate'}}</button>
  <button class="button text" (click)="setOrder(row)">Reorder</button><button class="button text" [disabled]="action.busy()" (click)="archive(row._id)">Archive</button></div></ng-template>
</ws-data-table>}
<ws-pagination [page]="list.data()?.pagination ?? null" (change)="load($event)" /></div>`})
export class AdminBannersComponent {
  private readonly service=inject(AdminService);private readonly dialog=inject(Dialog);
  readonly list=new Resource<Page<AdminRecord>>();readonly action=new Action();readonly preview=signal('');readonly id=signal('');readonly editor=signal(false);
  readonly files=signal<File[]>([]);readonly values=signal<FormValues>({});readonly reordering=signal('');readonly orderValues=signal<FormValues>({});
  readonly imageUrl=imageUrl;
  readonly orderFields:Field[]=[{key:'displayOrder',label:'Display order',type:'number',required:true,min:0,max:Number.MAX_SAFE_INTEGER}];
  readonly fields:Field[]=[
    {key:'title',label:'Title',required:true,maxLength:120},{key:'imageAlt',label:'Image alternative text',required:true,maxLength:160},
    {key:'subtitle',label:'Subtitle',type:'textarea',maxLength:500},{key:'linkPath',label:'Store link path (/catalog)',maxLength:500},
    {...select('displayPosition','Display position',['hero','featured','announcement'],true),initial:'hero'},
    {...this.orderFields[0],initial:0},{key:'startsAt',label:'Starts at (local time)',type:'datetime-local'},{key:'endsAt',label:'Ends at (local time)',type:'datetime-local'},
    {key:'isActive',label:'Active',type:'checkbox',initial:true},
  ];
  private page=1;
  constructor(){this.load();}
  load(page=this.page){this.page=page;this.list.load(this.service.get<Page<AdminRecord>>('/banners',{page}));}
  edit(id?:string){
    const set=(row:AdminRecord)=>{this.id.set(id ?? '');this.files.set([]);this.preview.set(String(row['imagePath'] ?? ''));this.values.set(Object.fromEntries(this.fields.map(field=>[
    field.key,field.type==='datetime-local'?localTimestamp(row[field.key]):(row[field.key] ?? field.initial ?? '') as string|number|boolean,
    ])));this.editor.set(true);};
    if(id)this.action.send(this.service.get('/banners/'+id),set);else set({});
  }
  save(values:FormValues){
    const id=this.id();const body:AdminRecord={...values,linkPath:values['linkPath']||null,startsAt:asTimestamp(values['startsAt']),endsAt:asTimestamp(values['endsAt'])};
    const files=this.files();
    if(body['startsAt'] && body['endsAt'] && String(body['startsAt'])>=String(body['endsAt'])){this.action.error.set('End time must follow the start time.');return;}
    this.action.run(async()=>{
      // Multipart values cannot represent null. Clear previously set options through the JSON update.
      const clear:AdminRecord={};
      if(id && files.length)for(const key of ['linkPath','startsAt','endsAt'])if(body[key]===null && this.values()[key])clear[key]=null;
      if(Object.keys(clear).length)await firstValueFrom(this.service.write('PATCH','/banners/'+id,clear));
      return firstValueFrom(this.service.write(id?'PATCH':'POST',id?'/banners/'+id:'/banners',withImages(body,files,'image')));
    },()=>{this.editor.set(false);this.load();},'Banner saved.');
  }
  toggle(row:AdminRecord){this.action.send(this.service.write('PATCH','/banners/'+row['_id']+'/status',{isActive:!row['isActive']}),()=>this.load(),'Banner status updated.');}
  setOrder(row:AdminRecord){this.reordering.set(String(row['_id']));this.orderValues.set({displayOrder:Number(row['displayOrder'])});}
  reorder(values:FormValues){this.action.send(this.service.write('PATCH','/banners/reorder',{items:[{id:this.reordering(),displayOrder:values['displayOrder']}]}),()=>{this.reordering.set('');this.load();},'Display order saved.');}
  async archive(id:string){if(await confirmWith(this.dialog,'Archive this homepage banner?'))this.action.send(this.service.write('DELETE','/banners/'+id),()=>this.load(this.list.data()?.items.length===1 && this.page>1?this.page-1:this.page),'Banner archived.');}
}
