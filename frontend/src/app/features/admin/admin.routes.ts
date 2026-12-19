import { Routes } from '@angular/router';
const taxonomy=()=>import('./categories/manage-subcategories/admin-taxonomy.component').then(module=>module.AdminTaxonomyComponent);
const product=()=>import('./products/edit-product/admin-product.component').then(module=>module.AdminProductComponent);
const stock=()=>import('./inventory/stock-list/admin-stock.component').then(module=>module.AdminStockComponent);
const stockOperation=()=>import('./inventory/update-stock/stock-operation.component').then(module=>module.StockOperationComponent);
const bulk=()=>import('./inventory/bulk-import/bulk-operations.component').then(module=>module.BulkOperationsComponent);
const records=()=>import('./admin-records.component').then(module=>module.AdminRecordsComponent);
const analytics=()=>import('./analytics/overview/admin-analytics.component').then(module=>module.AdminAnalyticsComponent);
const recordAreas=['customers','orders','payments','reviews','support','audit-logs'];
export const adminRoutes:Routes=[{
  path:'',loadComponent:()=>import('../../layouts/admin-layout/admin-layout.component').then(module=>module.AdminLayoutComponent),
  children:[
    {path:'',pathMatch:'full',redirectTo:'dashboard'},
    {path:'dashboard',title:'Administration | Winestore',loadComponent:()=>import('./dashboard/dashboard.component').then(module=>module.DashboardComponent)},
    {path:'products',loadComponent:()=>import('./products/product-list/admin-products.component').then(module=>module.AdminProductsComponent)},
    {path:'products/new',data:{mode:'new'},loadComponent:product},{path:'products/:id/edit',data:{mode:'edit'},loadComponent:product},{path:'products/:id',loadComponent:product},
    ...['categories','subcategories','brands'].map(area=>({path:area,data:{area},loadComponent:taxonomy})),
    {path:'inventory',loadComponent:stock},
    ...['low-stock','out-of-stock','history'].map(mode=>({path:'inventory/'+mode,data:{mode},loadComponent:stock})),
    {path:'inventory/import',loadComponent:bulk},{path:'inventory/:id',loadComponent:stockOperation},
    {path:'pricing',data:{mode:'pricing'},loadComponent:stock},{path:'pricing/bulk',data:{mode:'pricing'},loadComponent:bulk},
    {path:'pricing/:id',data:{mode:'pricing'},loadComponent:stockOperation},
    ...recordAreas.flatMap(area=>[{path:area,data:{area},loadComponent:records},{path:area+'/:id',data:{area},loadComponent:records}]),
    {path:'customers/:id/history/:history',data:{area:'customers'},loadComponent:records},
    {path:'banners',loadComponent:()=>import('./banners/banner-list/admin-banners.component').then(module=>module.AdminBannersComponent)},
    {path:'analytics',pathMatch:'full',redirectTo:'analytics/overview'},
    {path:'analytics/ai',loadComponent:()=>import('./ai/admin-ai.component').then(module=>module.AdminAiComponent)},
    {path:'analytics/:type',loadComponent:analytics},{path:'reports',data:{mode:'reports'},loadComponent:analytics},
    {path:'regulations',loadComponent:()=>import('./regulations/state-restrictions/admin-regulations.component').then(module=>module.AdminRegulationsComponent)},
    {path:'notifications',loadComponent:()=>import('../customer/notifications/customer-notifications.component').then(module=>module.CustomerNotificationsComponent)},
    {path:'settings',loadComponent:()=>import('./settings/store-settings/admin-settings.component').then(module=>module.AdminSettingsComponent)},
    {path:'profile',loadComponent:()=>import('./settings/admin-profile/admin-profile.component').then(module=>module.AdminProfileComponent)},
    {path:'change-password',data:{mode:'change-password'},loadComponent:()=>import('../auth/login/account-form.component').then(module=>module.AccountFormComponent)},
    {path:'**',redirectTo:'dashboard'},
  ],
}];
