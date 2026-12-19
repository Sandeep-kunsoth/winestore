export const endpoints = {
  health:'/health', auth:'/auth', users:'/users', products:'/products', categories:'/categories',
  subcategories:'/subcategories', brands:'/brands', inventory:'/admin/inventory', cart:'/cart', wishlist:'/wishlist',
  orders:'/orders', payments:'/payments', addresses:'/addresses', reviews:'/reviews', banners:'/banners',
  notifications:'/notifications', analytics:'/admin/analytics', support:'/support/tickets', settings:'/settings',
  admin:'/admin',
} as const;
export const endpointId = (base:string, id:string) => base + '/' + encodeURIComponent(id);
