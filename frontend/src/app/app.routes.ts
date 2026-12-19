import { Routes } from '@angular/router';
import { ageGuard } from './core/guards/age.guard';
import { customerGuard } from './core/guards/customer.guard';
import { adminGuard } from './core/guards/admin.guard';
import { catalog } from './features/products/products.routes';
const info=()=>import('./features/static-pages/about-us/info.component').then(module=>module.InfoComponent);
const publicRoutes:Routes=[
  {path:'',pathMatch:'full',title:'Winestore | Beverage Catalog',loadComponent:()=>import('./features/home/home.component').then(module=>module.HomeComponent)},
  {path:'catalog',title:'Catalog | Winestore',loadComponent:catalog},
  {path:'search',title:'Search | Winestore',loadComponent:catalog},
  {path:'products',loadChildren:()=>import('./features/products/products.routes').then(module=>module.productsRoutes)},
  {path:'categories',loadChildren:()=>import('./features/categories/categories.routes').then(module=>module.categoryRoutes)},
  {path:'subcategories/:slug',data:{filter:'subcategory'},loadComponent:catalog},
  {path:'collections/:slug',data:{filter:'collection'},loadComponent:catalog},
  {path:'brands',loadComponent:()=>import('./features/categories/category-page/brand-index.component').then(module=>module.BrandIndexComponent)},
  {path:'brands/:slug',data:{filter:'brand'},loadComponent:catalog},
  {path:'recently-viewed',loadComponent:()=>import('./features/products/recently-viewed/recently-viewed.component').then(module=>module.RecentlyViewedComponent)},
  {path:'account',canActivate:[customerGuard],loadChildren:()=>import('./features/customer/customer.routes').then(module=>module.customerRoutes)},
  {path:'cart',canActivate:[customerGuard],loadComponent:()=>import('./features/cart/cart.component').then(module=>module.CartComponent)},
  {path:'wishlist',canActivate:[customerGuard],loadComponent:()=>import('./features/wishlist/wishlist.component').then(module=>module.WishlistComponent)},
  {path:'checkout',canActivate:[ageGuard],loadChildren:()=>import('./features/checkout/checkout.routes').then(module=>module.checkoutRoutes)},
  {path:'orders',canActivate:[customerGuard],loadChildren:()=>import('./features/orders/orders.routes').then(module=>module.ordersRoutes)},
  ...['about','contact','faq','privacy','terms','cancellation','responsible-consumption','forbidden'].map(page=>({path:page,data:{page},loadComponent:info})),
  ...['indian','international'].map(value=>({path:value,data:{filter:'collection',value},loadComponent:catalog})),
  {path:':parent/:slug',data:{filter:'subcategory'},loadComponent:catalog},
  {path:':slug',data:{filter:'category'},loadComponent:catalog},
  {path:'**',data:{page:'not-found'},title:'Page not found | Winestore',loadComponent:info},
];
export const routes:Routes=[
  {path:'auth',loadComponent:()=>import('./layouts/auth-layout/auth-layout.component').then(module=>module.AuthLayoutComponent),
    loadChildren:()=>import('./features/auth/auth.routes').then(module=>module.authRoutes)},
  {path:'admin',canActivate:[adminGuard],loadChildren:()=>import('./features/admin/admin.routes').then(module=>module.adminRoutes)},
  {path:'',loadComponent:()=>import('./layouts/public-layout/public-layout.component').then(module=>module.PublicLayoutComponent),children:publicRoutes},
];
