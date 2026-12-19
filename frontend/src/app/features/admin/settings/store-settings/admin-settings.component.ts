import { Component,computed,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminService,AdminRecord } from '../../../../core/services/admin.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent,Value } from '../../../../shared/components/record-form/record-form.component';
import { readPath } from '../../../../shared/components/data-table/data-table.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
const flags:Record<string,Record<string,string>>={
  homepage:{showBanners:'Show homepage banners',showFeatured:'Show featured products',showNewArrivals:'Show new arrivals'},
  lowStock:{alertsEnabled:'Enable low-stock alerts'},
  featureFlags:{catalogEnabled:'Show homepage catalog',reviewsEnabled:'Show storefront review form',reviewModerationRequired:'Require review moderation',supportEnabled:'Show support prompt'},
  notificationPreferences:{stock:'Stock notifications',customerRegistrations:'Customer registration notices',orders:'Simulated order notices',reviews:'Review notices',support:'Support notices',security:'Security notices'},
};
@Component({imports:[RouterLink,RecordFormComponent,ErrorMessageComponent,SkeletonLoaderComponent],template:`
<header class="page-head"><h1>Store settings</h1><p>Manage public information, homepage visibility and administrative preferences.</p>
<div class="actions"><a routerLink="/admin/profile">Administrator profile</a><a routerLink="/admin/change-password">Change password</a></div></header>
<div class="stack"><ws-error [message]="resource.error() || action.error()" />
@if(resource.busy()){<ws-skeleton />}
@if(resource.data()){<div class="panel"><p>Currency · INR</p><ws-record-form [fields]="fields" [values]="values()" [busy]="action.busy()" (submitted)="save($event)" /></div>}</div>`})
export class AdminSettingsComponent {
  private readonly service=inject(AdminService);
  private readonly publicSettings=inject(SettingsService);
  readonly resource=new Resource<AdminRecord>();readonly action=new Action();
  readonly fields:Field[]=[
    {key:'storeName',label:'Store name',required:true,maxLength:120},{key:'supportEmail',label:'Support email',type:'email',maxLength:254},
    {key:'storeDescription',label:'Store description',type:'textarea',maxLength:1000},{key:'contactInformation',label:'Contact information',type:'textarea',maxLength:500},
    {key:'storeLogo',label:'Logo HTTPS URL',type:'url',maxLength:2048},{key:'publicAnnouncement',label:'Public announcement',type:'textarea',maxLength:500},
    {key:'maintenanceMode',label:'Show maintenance notice',type:'checkbox'},
    {key:'lowStock.defaultThreshold',label:'Default threshold for new inventory',type:'number',required:true,min:0,max:Number.MAX_SAFE_INTEGER},
    {key:'defaultDeliveryChargePaise',label:'Default demonstration delivery setting (paise)',type:'number',required:true,min:0,max:Number.MAX_SAFE_INTEGER,hint:'The current order simulator records a zero delivery charge.'},
    ...Object.entries(flags).flatMap(([group,fields])=>Object.entries(fields).map(([key,label])=>({key:group+'.'+key,label,type:'checkbox' as const}))),
  ];
  readonly values=computed<FormValues>(()=>Object.fromEntries(this.fields.map(field=>[field.key,
    (readPath(this.resource.data() ?? {},field.key) ?? (field.type==='checkbox'?false:'')) as Value,
  ])));
  constructor(){this.resource.load(this.service.get('/settings'));}
  save(values:FormValues){
    const body:AdminRecord={};
    for(const [path,value] of Object.entries(values)){
      const [key,nested]=path.split('.');
      if(nested){const group=(body[key] as AdminRecord|undefined) ?? {};group[nested]=value;body[key]=group;}
      else body[key]=['supportEmail','storeLogo'].includes(key) && !value ? null:value;
    }
    this.action.send(this.service.write('PATCH','/settings',body),data=>{this.resource.data.set(data);this.publicSettings.invalidate();},'Store settings saved.');
  }
}
