import { Component,inject,signal } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { Validators } from '@angular/forms';
import { AddressService } from '../../../../core/services/address.service';
import { Address,AddressInput } from '../../../../models/address.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { confirmWith } from '../../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { phoneValidator } from '../../../../shared/validators/phone.validator';
@Component({imports:[RecordFormComponent,EmptyStateComponent,ErrorMessageComponent,SkeletonLoaderComponent],template:`
<div class="between page-head"><h1>Saved addresses</h1><button class="button" (click)="edit()">Add address</button></div>
<ws-error [message]="resource.error() || action.error()" />
@if(formOpen()){<section class="panel stack"><h2>{{id()?'Edit address':'Add address'}}</h2><p>Use a fictional address for demonstration workflows.</p>
<ws-record-form [fields]="id()?fields:createFields" [values]="values()" [busy]="action.busy()" (submitted)="save($event)" />
<div><button class="button secondary" (click)="formOpen.set(false)">Close editor</button></div></section>}
@if(resource.busy()){<ws-skeleton [slots]="[0]" />}
<div class="content-grid">
@for(address of resource.data() ?? [];track address._id){
<article class="panel stack"><div><strong>{{address.recipientName}} · {{address.addressType}}</strong>@if(address.isDefault){<small> · Default</small>}
<p>{{address.line1}} {{address.line2}}<br>{{address.city}}, {{address.state}} {{address.postalCode}}<br>{{address.phoneNumber}}</p></div>
<div class="actions"><button class="button text" (click)="edit(address._id)">Edit</button>@if(!address.isDefault){<button class="button text" (click)="setDefault(address._id)" [disabled]="action.busy()">Set default</button>}
<button class="button text" (click)="remove(address._id)" [disabled]="action.busy()">Remove</button></div></article>
}@empty{@if(!resource.busy() && !resource.error()){<ws-empty title="No saved addresses" />}}
</div>`})
export class AddressesComponent {
  private readonly service=inject(AddressService);private readonly dialog=inject(Dialog);
  readonly resource=new Resource<Address[]>();readonly action=new Action();readonly formOpen=signal(false);
  readonly id=signal<string|undefined>(undefined);readonly values=signal<FormValues>({});
  readonly fields:Field[]=[
    {key:'recipientName',label:'Recipient name',required:true,maxLength:100,validators:[Validators.minLength(2)]},
    {key:'phoneNumber',label:'Fictional Indian mobile',type:'tel',required:true,validators:[phoneValidator]},
    {key:'line1',label:'Address line 1',required:true,maxLength:200},{key:'line2',label:'Address line 2',maxLength:200},
    {key:'landmark',label:'Landmark',maxLength:120},{key:'city',label:'City',required:true,maxLength:100},
    {key:'state',label:'State or territory',required:true,maxLength:100},
    {key:'postalCode',label:'Postal code',required:true,validators:[Validators.pattern(/^[1-9][0-9]{5}$/)]},
    {key:'addressType',label:'Address type',type:'select',required:true,initial:'home',options:['home','work','other'].map(value=>({value,label:value}))},
  ];
  readonly createFields:Field[]=[...this.fields,{key:'isDefault',label:'Set as default',type:'checkbox'}];
  constructor(){this.load();}
  load(){this.resource.load(this.service.list());}
  edit(id?:string){
    if(!id){this.id.set(undefined);this.values.set(Object.fromEntries(this.createFields.map(field=>[field.key,field.initial ?? (field.type==='checkbox'?false:'')])));this.formOpen.set(true);return;}
    this.action.send(this.service.get(id),address=>{
      this.id.set(id);this.values.set(Object.fromEntries(this.fields.map(field=>[field.key,(address[field.key as keyof Address] ?? '') as string])));this.formOpen.set(true);
    });
  }
  save(values:FormValues){const body=values as unknown as AddressInput;this.action.send(this.service.save(body,this.id()),()=>{this.formOpen.set(false);this.load();},'Address saved.');}
  setDefault(id:string){this.action.send(this.service.setDefault(id),()=>this.load(),'Default address updated.');}
  async remove(id:string){if(await confirmWith(this.dialog,'Remove this saved address?'))this.action.send(this.service.remove(id),()=>this.load(),'Address removed.');}
}
