import { Component,computed,inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from '@angular/cdk/dialog';
import { Validators } from '@angular/forms';
import { AdminService,AdminRecord } from '../../../../core/services/admin.service';
import { CategoryService } from '../../../../core/services/category.service';
import { Category } from '../../../../models/category.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { DataTableComponent } from '../../../../shared/components/data-table/data-table.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { confirmWith } from '../../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { words } from '../../../../shared/components/record-view/record-view.component';
@Component({imports:[RecordFormComponent,DataTableComponent,SkeletonLoaderComponent,ErrorMessageComponent],template:`
<header class="page-head between"><h1>{{title()}}</h1><button class="button" (click)="edit()">Add {{single()}}</button></header>
<div class="stack"><ws-error [message]="items.error() || action.error() || categories.error()" />
@if(editor()){<section class="panel stack"><div class="between"><h2>{{id()?'Edit':'Add'}} {{single()}}</h2><button class="button text" (click)="editor.set(false)">Close editor</button></div>
<ws-record-form [fields]="fields()" [values]="values()" [busy]="action.busy()" (submitted)="save($event)" /></section>}
@if(items.busy()){<ws-skeleton />}
@else{<ws-data-table [label]="title()" [rows]="rows()" [columns]="columns()">
<ng-template #rowActions let-item><div class="actions"><button class="button text" (click)="edit(item)">Edit</button>
@if(item.isActive){<button class="button text" [disabled]="action.busy()" (click)="remove(item)">Deactivate</button>}
@else{<button class="button text" [disabled]="action.busy()" (click)="activate(item)">Reactivate</button>}</div></ng-template>
</ws-data-table>}</div>`})
export class AdminTaxonomyComponent {
  private readonly admin=inject(AdminService);private readonly dialog=inject(Dialog);
  readonly items=new Resource<AdminRecord[]>();readonly categories=new Resource<Category[]>();readonly action=new Action();
  readonly area=signal('categories');readonly editor=signal(false);readonly id=signal('');readonly values=signal<FormValues>({});
  readonly title=computed(()=>words(this.area()));readonly single=computed(()=>({categories:'category',subcategories:'subcategory',brands:'brand'})[this.area()] ?? '');
  readonly fields=computed<Field[]>(()=>[
    {key:'name',label:'Name',required:true,maxLength:120},
    ...(this.area()==='subcategories'?[{key:'category',label:'Parent category',type:'select',required:true,options:(this.categories.data() ?? []).map(item=>({value:item._id,label:item.name}))} as Field]:
    [{key:'description',label:'Description',type:'textarea',maxLength:1000} as Field]),
    ...(this.area()==='brands'?[{key:'countryOfOrigin',label:'Country of origin (two-letter code)',maxLength:2,validators:[Validators.pattern(/^[A-Za-z]{2}$/)]},{key:'logo',label:'Logo HTTPS URL',type:'url',maxLength:2048}] as Field[]:[]),
    {key:'isActive',label:'Active',type:'checkbox',initial:true},
  ]);
  readonly columns=computed(()=>this.area()==='subcategories'?['name','parentName','productCount','isActive']:['name','description','productCount','isActive']);
  constructor(){
    const taxonomy=inject(CategoryService);this.categories.load(taxonomy.list(true));
    inject(ActivatedRoute).data.pipe(takeUntilDestroyed()).subscribe(data=>{this.area.set(String(data['area']));this.editor.set(false);this.load();});
  }
  rows(){return (this.items.data() ?? []).map(item=>({...item,parentName:this.categories.data()?.find(category=>category._id===item['category'])?.name}));}
  path(id?:unknown){return '/'+this.area()+(id?'/'+String(id):'');}
  load(){this.items.load(this.admin.get<AdminRecord[]>(this.path()),true);}
  edit(item?:AdminRecord){
    this.id.set(String(item?.['_id'] ?? ''));
    this.values.set(Object.fromEntries(this.fields().map(field=>[field.key,(item?.[field.key] ?? field.initial ?? '') as string|boolean])));
    this.editor.set(true);
  }
  save(values:FormValues){
    const body={...values};
    if(this.area()==='brands'){
      if(!values['countryOfOrigin'])delete body['countryOfOrigin'];
      if(!values['logo'])body['logo']=null;
    }
    this.action.send(this.admin.write(this.id()?'PATCH':'POST',this.path(this.id()),body),()=>{this.editor.set(false);this.load();},'Catalog entry saved.');
  }
  activate(item:AdminRecord){this.action.send(this.admin.write('PATCH',this.path(item['_id']),{isActive:true}),()=>this.load(),'Catalog entry reactivated.');}
  async remove(item:AdminRecord){if(await confirmWith(this.dialog,'Deactivate '+String(item['name'])+'?'))this.action.send(this.admin.write('DELETE',this.path(item['_id'])),()=>this.load(),'Catalog entry deactivated.');}
}
