import { Routes } from '@angular/router';
import { guestGuard } from '../../core/guards/guest.guard';
const loadForm=()=>import('./login/account-form.component').then(module=>module.AccountFormComponent);
export const authRoutes:Routes=[
  {path:'',pathMatch:'full',redirectTo:'login'},
  ...['login','register','verify-email','resend-verification','forgot-password','reset-password'].map(mode=>({path:mode,canActivate:[guestGuard],data:{mode},loadComponent:loadForm})),
];
