import { Component,computed,inject } from '@angular/core';
import { ActivatedRoute,Router,RouterLink } from '@angular/router';
import { Validators } from '@angular/forms';
import { Dialog } from '@angular/cdk/dialog';
import { UserService } from '../../../core/services/user.service';
import { AuthService } from '../../../core/services/auth.service';
import { User } from '../../../models/user.model';
import { Action,Resource } from '../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../shared/components/record-form/record-form.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { confirmWith } from '../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { phoneValidator } from '../../../shared/validators/phone.validator';
import { ageValidator } from '../../../shared/validators/age.validator';
import { ToastService } from '../../../shared/components/toast/toast.component';
const mutable=['fullName','email','mobileNumber','dateOfBirth','state','profileImage'] as const;
@Component({imports:[RouterLink,RecordFormComponent,ErrorMessageComponent,SkeletonLoaderComponent],template:`
<header class="page-head"><h1>{{mode==='edit'?'Edit profile':mode==='settings'?'Account settings':'My profile'}}</h1></header>
<ws-error [message]="resource.error() || action.error()" />
@if(resource.busy()){<ws-skeleton [slots]="[0]" />}
@if(resource.data();as user){
  @if(mode==='edit'){<div class="panel"><ws-record-form [values]="values()" [fields]="fields" [busy]="action.busy()" (submitted)="save($event)" /></div>}
  @else if(mode==='settings'){
    <div class="stack"><a routerLink="/account/change-password">Change password</a>
    <section class="panel"><h2>Deactivate account</h2><p>Deactivation revokes your sessions. Confirm with your current password.</p>
    <ws-record-form [fields]="deactivation" [busy]="action.busy()" submitLabel="Deactivate account" (submitted)="deactivate($event)" /></section></div>
  } @else {
    <section class="panel stack"><dl class="content-grid">
      <div><dt>Full name</dt><dd>{{user.fullName}}</dd></div><div><dt>Email</dt><dd>{{user.email}}</dd></div>
      <div><dt>Mobile</dt><dd>{{user.mobileNumber || '—'}}</dd></div><div><dt>State or territory</dt><dd>{{user.state || '—'}}</dd></div>
      <div><dt>Verified email</dt><dd>{{user.emailVerified?'Yes':'Pending'}}</dd></div><div><dt>Status</dt><dd>{{user.status}}</dd></div></dl>
      <div><a routerLink="/account/profile/edit" class="button">Edit profile</a></div></section>
  }
}`})
export class CustomerProfileComponent {
  private readonly users=inject(UserService);private readonly auth=inject(AuthService);
  private readonly router=inject(Router);private readonly toast=inject(ToastService);private readonly dialog=inject(Dialog);
  readonly mode=inject(ActivatedRoute).snapshot.data['mode'] ?? 'view';
  readonly resource=new Resource<User>();readonly action=new Action();
  readonly values=computed<FormValues>(():FormValues=>{const user=this.resource.data();return user?{fullName:user.fullName,email:user.email,mobileNumber:user.mobileNumber ?? '',state:user.state ?? '',dateOfBirth:user.dateOfBirth?.slice(0,10) ?? '',profileImage:user.profileImage ?? '',currentPassword:''}:{};});
  readonly deactivation:Field[]=[{key:'currentPassword',label:'Current password',type:'password',autocomplete:'current-password',required:true}];
  readonly fields:Field[]=[
  {key:'fullName',label:'Full name',required:true,maxLength:100,validators:[Validators.minLength(2)]},{key:'email',label:'Email',type:'email',required:true},
  {key:'mobileNumber',label:'Mobile number',type:'tel',validators:[phoneValidator]},{key:'dateOfBirth',label:'Birth date',type:'date',validators:[ageValidator]},
  {key:'state',label:'State or territory',maxLength:80},{key:'profileImage',label:'Profile image (HTTPS URL)',type:'url',maxLength:2048},
  {...this.deactivation[0],required:false,hint:'Required when changing your email, mobile, date of birth or state.'}];
  constructor(){this.resource.load(this.users.profile());}
  save(values:FormValues){
    const previous=this.values();const changed:FormValues={};
    for(const key of mutable)if(values[key]!==previous[key])changed[key]=key==='profileImage'&&!values[key]?null:values[key];
    if(!Object.keys(changed).length){this.toast.show('There are no changes to save.');return;}
    if(values['currentPassword'])changed['currentPassword']=values['currentPassword'];
    else if(['email','mobileNumber','dateOfBirth','state'].some(key=>key in changed)){this.action.error.set('Enter your current password to change sensitive profile details.');return;}
    this.action.send(this.users.save(changed),response=>{
      this.toast.show(response.message);
      if(!response.data.emailVerified){this.auth.clear();void this.router.navigate(['/auth/verify-email']);}
      else {this.auth.updateUser(response.data);void this.router.navigate(['/account/profile']);}
    });
  }
  async deactivate(values:FormValues){
    if(await confirmWith(this.dialog,'Deactivate this account and revoke its sessions?')) this.action.send(this.users.deactivate(String(values['currentPassword'])),()=>{this.auth.clear();void this.router.navigateByUrl('/');},'Account deactivated.');
  }
}
