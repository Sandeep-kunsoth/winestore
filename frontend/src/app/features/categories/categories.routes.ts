import { Routes } from '@angular/router';
import { catalog } from '../products/products.routes';
export const categoryRoutes:Routes=[{path:':slug',data:{filter:'category'},loadComponent:catalog}];
