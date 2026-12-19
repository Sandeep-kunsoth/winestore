import { Component,computed,inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminService } from '../../../../core/services/admin.service';
import { AuthService } from '../../../../core/services/auth.service';
import { User } from '../../../../models/user.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
@Component({imports:[RouterLink,RecordFormComponent,ErrorMessageComponent,SkeletonLoaderComponent],template:`
<header class="page-head"><h1>Administrator profile</h1><p>Enter the current password before applying updates.</p><a routerLink="/admin/change-password">Change password</a></header>
<div class="stack"><ws-error [message]="resource.error() || action.error()" />
@if(resource.busy()){<ws-skeleton />}
@if(resource.data();as user){<div class="panel stack"><p>{{user.email}}</p><ws-record-form [fields]="fields" [values]="values()" [busy]="action.busy()" (submitted)="save($event)" /></div>}</div>`})
export class AdminProfileComponent {
  private readonly service=inject(AdminService);private readonly auth=inject(AuthService);
  readonly resource=new Resource<User>();readonly action=new Action();
  readonly fields:Field[]=[{key:'fullName',label:'Full name',required:true,maxLength:100},{key:'profileImage',label:'Profile image HTTPS URL',type:'url',maxLength:2048},
    {key:'currentPassword',label:'Current password',type:'password',required:true,autocomplete:'current-password'}];
  readonly values=computed<FormValues>(()=>({fullName:this.resource.data()?.fullName ?? '',profileImage:this.resource.data()?.profileImage ?? '',currentPassword:''}));
  constructor(){this.resource.load(this.service.get<User>('/profile'));}
  save(values:FormValues){this.action.send(this.service.write<User>('PATCH','/profile',{...values,profileImage:values['profileImage']||null}),user=>{this.resource.data.set(user);this.auth.updateUser(user);},'Administrator profile updated.');}
}
