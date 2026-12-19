import { Routes } from '@angular/router';
const profile=()=>import('./profile/customer-profile.component').then(module=>module.CustomerProfileComponent);
const support=()=>import('../support/my-tickets/support.component').then(module=>module.SupportComponent);
export const customerRoutes:Routes=[{
  path:'',loadComponent:()=>import('../../layouts/customer-layout/customer-layout.component').then(module=>module.CustomerLayoutComponent),children:[
    {path:'',pathMatch:'full',loadComponent:()=>import('./dashboard/customer-dashboard.component').then(module=>module.CustomerDashboardComponent)},
    {path:'profile',loadComponent:profile},{path:'profile/edit',data:{mode:'edit'},loadComponent:profile},
    {path:'settings',data:{mode:'settings'},loadComponent:profile},
    {path:'addresses',loadComponent:()=>import('./addresses/address-list/addresses.component').then(module=>module.AddressesComponent)},
    {path:'reviews',loadComponent:()=>import('./my-reviews/my-reviews.component').then(module=>module.MyReviewsComponent)},
    {path:'notifications',loadComponent:()=>import('./notifications/customer-notifications.component').then(module=>module.CustomerNotificationsComponent)},
    {path:'recently-viewed',loadComponent:()=>import('../products/recently-viewed/recently-viewed.component').then(module=>module.RecentlyViewedComponent)},
    {path:'support',loadComponent:support},{path:'support/:id',loadComponent:support},
    {path:'change-password',data:{mode:'change-password'},loadComponent:()=>import('../auth/login/account-form.component').then(module=>module.AccountFormComponent)},
  ],
}];
