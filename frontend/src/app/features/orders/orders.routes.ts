import { Routes } from '@angular/router';
const detail=()=>import('./order-details/order-details.component').then(module=>module.OrderDetailsComponent);
export const ordersRoutes:Routes=[
  {path:'',pathMatch:'full',loadComponent:()=>import('./order-history/order-history.component').then(module=>module.OrderHistoryComponent)},
  {path:':id/confirmation',data:{mode:'confirmation'},loadComponent:detail},
  {path:':id/tracking',data:{mode:'tracking'},loadComponent:detail},
  {path:':id/invoice',data:{mode:'invoice'},loadComponent:detail},
  {path:':id',data:{mode:'detail'},loadComponent:detail},
];
