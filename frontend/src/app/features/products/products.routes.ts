import { Routes } from '@angular/router';
export const catalog = () => import('./all-products/catalog.component').then(module=>module.CatalogComponent);
export const productsRoutes:Routes=[
  {path:'',loadComponent:catalog},
  {path:':id',loadComponent:()=>import('./product-details/product-details.component').then(module=>module.ProductDetailsComponent)},
];
