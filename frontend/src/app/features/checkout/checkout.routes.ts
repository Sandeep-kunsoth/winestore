import { Routes } from '@angular/router';
export const checkoutRoutes:Routes=[{path:'',loadComponent:()=>import('./checkout-page/checkout.component').then(module=>module.CheckoutComponent)}];
