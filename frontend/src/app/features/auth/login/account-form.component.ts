import { Component, inject, computed } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Validators, ValidatorFn } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { Action } from '../../../shared/workflow';
import { Field, FormValues, RecordFormComponent } from '../../../shared/components/record-form/record-form.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { passwordValidator } from '../../../shared/validators/password.validator';
import { confirmPasswordValidator } from '../../../shared/validators/confirm-password.validator';
import { phoneValidator } from '../../../shared/validators/phone.validator';
import { ageValidator } from '../../../shared/validators/age.validator';
import { ToastService } from '../../../shared/components/toast/toast.component';

type Mode='login'|'register'|'verify-email'|'resend-verification'|'forgot-password'|'reset-password'|'change-password';
const email:Field={key:'email',label:'Email address',type:'email',required:true,autocomplete:'email',maxLength:254,span:true};
const bytes:ValidatorFn = control => new TextEncoder().encode(control.value ?? '').length > 72 ? {passwordBytes:true} : null;
const loginPassword:Field={key:'password',label:'Password',type:'password',required:true,autocomplete:'current-password',span:true,validators:[bytes]};
const strong:Field={...loginPassword,autocomplete:'new-password',validators:[passwordValidator]};
const confirm:Field={...strong,key:'confirmPassword',label:'Confirm password',validators:[]};
const token:Field={key:'token',label:'Code from your email',required:true,maxLength:64,span:true,autocomplete:'one-time-code',validators:[Validators.pattern(/^[a-f0-9]{64}$/)]};
const titles:Record<Mode,string>={login:'Sign in',register:'Create an account','verify-email':'Verify your email','resend-verification':'Resend verification','forgot-password':'Forgot password','reset-password':'Reset password','change-password':'Change password'};
const fields:Record<Mode,Field[]>={
  login:[email,loginPassword],
  register:[
    {key:'fullName',label:'Full name',required:true,span:true,autocomplete:'name',maxLength:100,validators:[Validators.minLength(2)]},email,
    {key:'mobileNumber',label:'Indian mobile number',type:'tel',required:true,autocomplete:'tel',validators:[phoneValidator]},
    {key:'dateOfBirth',label:'Birth date',type:'date',required:true,validators:[ageValidator]},
    strong,confirm,{key:'termsAccepted',label:'I accept the demonstration terms',type:'checkbox',required:true},
  ],
  'verify-email':[token], 'resend-verification':[email], 'forgot-password':[email], 'reset-password':[token,strong,confirm],
  'change-password':[{...loginPassword,key:'currentPassword',label:'Current password'},{...strong,key:'newPassword',label:'New password'},confirm],
};
@Component({imports:[RouterLink,RecordFormComponent,ErrorMessageComponent],templateUrl:'./account-form.component.html'})
export class AccountFormComponent {
  private readonly route=inject(ActivatedRoute);
  private readonly data=toSignal(this.route.data,{initialValue:this.route.snapshot.data});
  private readonly query=toSignal(this.route.queryParamMap,{initialValue:this.route.snapshot.queryParamMap});
  private readonly auth=inject(AuthService);
  private readonly router=inject(Router);
  private readonly toast=inject(ToastService);
  readonly mode=computed(()=>(this.data()['mode'] ?? 'login') as Mode);
  readonly title=computed(()=>titles[this.mode()]);
  readonly fields=computed(()=>fields[this.mode()]);
  readonly initial=computed<FormValues>(():FormValues=>this.query().get('token') ? {token:this.query().get('token')} : {});
  readonly validators=computed(()=>this.fields().some(field=>field.key==='confirmPassword') ? [confirmPasswordValidator(this.mode()==='change-password'?'newPassword':'password')] : []);
  readonly action=new Action();
  submit(values:FormValues) {
    const mode=this.mode();
    if (mode==='login' || mode==='register') {
      this.action.send(mode==='login' ? this.auth.login({email:String(values['email']).trim(),password:String(values['password'])}) : this.auth.register(values),session=>{
        const intended=this.query().get('returnUrl') ?? '';
        const safe=intended?.startsWith('/') && !/^(?:\/\/|\/\\|\/auth(?:\/|$))/i.test(intended) && !/[\\\u0000-\u001f]/.test(intended);
        void this.router.navigateByUrl(session.role==='admin' ? '/admin/dashboard' : safe ? intended : session.redirectPath);
      });
    } else if (mode==='change-password') {
      this.action.send(this.auth.changePassword(values),response=>this.finish(response.message,'login'));
    } else {
      this.action.send(this.auth.action(mode,values),response=>this.finish(response.message,mode==='forgot-password'?'reset-password':mode==='resend-verification'?'verify-email':'login'));
    }
  }
  private finish(message:string,route:string) { this.toast.show(message); void this.router.navigate(['/auth',route]); }
}
