# Phase 8 frontend integration

The Angular app uses the existing JSON envelopes, typed feature projections and file responses. The prefixes below are relative to `/api`. Product and banner image paths come from the API and resolve through `/uploads`.

## Complete browser route inventory

| Access | Browser routes |
| --- | --- |
| Public home and catalog | `/`, `/catalog`, `/search`, `/products`, `/products/:id`, `/categories/:slug`, `/subcategories/:slug`, `/collections/indian`, `/collections/international`, `/brands`, `/brands/:slug`, `/recently-viewed` |
| Public information | `/about`, `/contact`, `/faq`, `/privacy`, `/terms`, `/cancellation`, `/responsible-consumption`, `/forbidden`. Unmatched public URLs show the page-not-found screen. |
| Guest authentication | `/auth/login`, `/auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`. `/auth` redirects to `/auth/login`. |
| Customer workspace | `/account`, `/account/profile`, `/account/profile/edit`, `/account/settings`, `/account/addresses`, `/account/reviews`, `/account/notifications`, `/account/recently-viewed`, `/account/support`, `/account/support/:id`, `/account/change-password` |
| Customer browsing and checkout | `/cart`, `/wishlist`, `/checkout`, `/orders`, `/orders/:id`, `/orders/:id/confirmation`, `/orders/:id/tracking`, `/orders/:id/invoice` |
| Administrator entry and catalog | `/admin/dashboard`, `/admin/products`, `/admin/products/new`, `/admin/products/:id`, `/admin/products/:id/edit`, `/admin/categories`, `/admin/subcategories`, `/admin/brands`. `/admin` redirects to `/admin/dashboard`. |
| Administrator inventory and pricing | `/admin/inventory`, `/admin/inventory/low-stock`, `/admin/inventory/out-of-stock`, `/admin/inventory/history`, `/admin/inventory/import`, `/admin/inventory/:id`, `/admin/pricing`, `/admin/pricing/bulk`, `/admin/pricing/:id` |
| Administrator customer and order operations | `/admin/customers`, `/admin/customers/:id`, `/admin/customers/:id/history/{orders,reviews,support}`, `/admin/orders`, `/admin/orders/:id`, `/admin/payments`, `/admin/payments/:id` |
| Administrator content and support | `/admin/reviews`, `/admin/reviews/:id`, `/admin/banners`, `/admin/support`, `/admin/support/:id`, `/admin/notifications` |
| Administrator reporting and configuration | `/admin/analytics/{overview,products,inventory,customers,orders,revenue}`, `/admin/reports`, `/admin/audit-logs`, `/admin/audit-logs/:id`, `/admin/regulations`, `/admin/settings`, `/admin/profile`, `/admin/change-password`. `/admin/analytics` redirects to `/admin/analytics/overview`. Unknown admin paths redirect to the dashboard. |

## Integration checklist

An item indicates a wired feature. Automated test depth is listed in the [testing report](testing-report.md).

| Feature | Matching backend resources | UI contract |
| --- | --- | --- |
| Authentication and password flows | `POST /auth/{register,login,refresh,logout,verify-email,resend-verification,forgot-password,reset-password}`, `PATCH /auth/change-password` | Common login, cookie rotation, role redirect, registration, email codes and authenticated password change |
| Homepage | `GET /settings/public`, `GET /banners`, `GET /categories`, `GET /products/{featured,new-arrivals,collections/indian,collections/international}`, `GET /products` | Public settings, scheduled banners, real featured and catalog inventory |
| Catalog and taxonomy | `GET /products`, `/products/search`, `/products/:id`, `/products/:id/related`, `/categories`, `/subcategories`, `/brands` | URL query filters, sorting, pagination, debounced suggestions and browser history |
| Profile and dashboard | `GET /users/dashboard`, `GET/PATCH/DELETE /users/profile` | Own profile, sensitive edits with password, account deactivation |
| History and reviews | `GET/DELETE /users/recently-viewed`, `POST /users/recently-viewed/:id`, `GET /users/reviews`, `GET/POST /products/:id/reviews`, `PATCH/DELETE /reviews/:id` | Guest in-memory history, saved customer history, published reviews, own editing and withdrawal |
| Cart and wishlist | `GET/DELETE /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/:id`, `GET/DELETE /wishlist`, `POST /wishlist/items`, `DELETE /wishlist/items/:id` | Current availability and exact totals, header counters, authenticated writes |
| Saved addresses | `GET/POST /addresses`, `GET/PATCH/DELETE /addresses/:id`, `PATCH /addresses/:id/default` | Owner checks, validated editor, default selection and removal |
| Demonstration checkout and tracking | `POST /orders/demo/preview`, `POST /orders/demo`, `GET /orders`, `GET /orders/:id`, `GET /orders/:id/{tracking,invoice}`, `POST /orders/:id/cancel`, `GET /payments/:orderId` | Sandbox eligibility, fixture selection, paid/failed/pending simulations, idempotency, history, cancellation and invoice |
| Notifications and support | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`, `DELETE /notifications/:id`, `GET/POST /support/tickets`, `GET /support/tickets/:id`, `POST /support/tickets/:id/reply`, `PATCH /support/tickets/:id/close` | Role-scoped inbox, unread badges, support threads and close |
| Administrator dashboard and catalog | `GET /admin/dashboard`, `GET /admin/products[/:id]`, `POST /products`, `PATCH/DELETE /products/:id`, `PATCH /admin/products/:id/{activate,featured}` | Server counts, actual stock chart, product CRUD, image FormData |
| Administrator taxonomy | `GET/POST /admin/{categories,subcategories,brands}`, `PATCH/DELETE /admin/{categories,subcategories,brands}/:id` | Lists include inactive records, parent selection, soft deactivation and reactivation |
| Administrator stock | `GET /admin/inventory`, `GET /admin/inventory/{summary,low-stock,out-of-stock,history}`, `GET /admin/inventory/:id[/history]`, `PATCH /admin/inventory/:id/{adjust,threshold}`, `POST /admin/inventory/{bulk-adjust,import/preview,import}` | Available and reserved units, adjustment reasons, stock history, JSON bulk and CSV preview/apply, row results and recoverable keys |
| Administrator pricing | `PATCH /products/:id/price`, `GET /admin/products/:id/price-history`, `PATCH /admin/products/bulk-price` | Exact paise updates, history, JSON/CSV imports and server row results |
| Administrator customers | `GET /admin/users`, `GET /admin/users/:id[/{orders,reviews,support}]`, `PATCH /admin/users/:id/{block,unblock}` | Customer filters, customer history and confirmed status changes |
| Administrator simulated orders and payments | `GET /admin/{orders,payments}`, `GET /admin/{orders,payments}/{:id,summary}`, `PATCH /admin/orders/:id/status`, `POST /admin/orders/:id/cancel`, `POST /admin/payments/:id/{refund,void}` | Status-filtered list, transition forms, simulated financial amounts and confirmation |
| Administrator content | `GET /admin/reviews[/{:id,summary}]`, `PATCH /admin/reviews/:id/{approve,reject,hide}`, `GET/POST /admin/banners`, `GET/PATCH/DELETE /admin/banners/:id`, `PATCH /admin/banners/:id/status`, `PATCH /admin/banners/reorder` | Moderation, raster upload, banner scheduling, activation and ordering |
| Analytics and reports | `GET /admin/analytics/{overview,products,inventory,customers,orders,revenue}`, `GET /admin/reports`, `GET /admin/reports/export` | Real observations, UTC dates and periods, exact financial display and CSV download |
| Administrator support and audit | `GET /admin/support/tickets[/{:id,summary}]`, `POST /admin/support/tickets/:id/reply`, `PATCH /admin/support/tickets/:id/status`, `GET /admin/auditlogs[/{:id,export}]` | Ticket conversations and transitions, filtered log list, details and CSV |
| Settings and regional drafts | `GET/PATCH /admin/settings`, `GET/PATCH /admin/profile`, `GET/POST /admin/regulations`, `GET/PATCH /admin/regulations/:id` | Public presentation, notification preferences, admin reauthentication, draft-only regulatory controls |

## Integration boundaries

- The browser uses canonical endpoints. API aliases and standalone reads already represented by the catalog or dashboard projection are available in the [API reference](api-documentation.md).
- Stock CSV preview uses the server preflight. The pricing endpoint validates CSV when submitted, so its server results are shown after submission.
- Checkout defaults to disabled. With a permitted fixture selected, the preview endpoint makes the runtime and eligibility decision. There is no public status probe or settings switch.
- A failed mutation is surfaced to the user. HTTP 422 batch responses can include validation rows, while a 207 response can include mixed row results. Keep the submitted details unchanged when retrying a recoverable request to reuse the same operation key.
- App navigation loads feature bundles on demand. Deployment requires a same-origin API and upload proxy and a client-route fallback as described in the [installation guide](installation-guide.md).


## Implementation files

The Phase 8 source, configuration, test and documentation files are listed below. Browser captures are linked in the testing report.

```text
backend/routes/adminRoutes.js
backend/tests/product.test.js
documentation/api-documentation.md
documentation/frontend-integration.md
documentation/installation-guide.md
documentation/system-architecture.md
documentation/testing-report.md
frontend/.gitignore
frontend/angular.json
frontend/package.json
frontend/package-lock.json
frontend/proxy.conf.json
frontend/public/images/catalog-editorial.webp
frontend/src/app/app.component.html
frontend/src/app/app.component.spec.ts
frontend/src/app/app.component.ts
frontend/src/app/app.config.ts
frontend/src/app/app.routes.ts
frontend/src/app/core/constants/api-endpoints.ts
frontend/src/app/core/constants/categories.ts
frontend/src/app/core/constants/roles.ts
frontend/src/app/core/guards/admin.guard.ts
frontend/src/app/core/guards/age.guard.ts
frontend/src/app/core/guards/auth.guard.ts
frontend/src/app/core/guards/customer.guard.ts
frontend/src/app/core/guards/guest.guard.ts
frontend/src/app/core/interceptors/auth.interceptor.ts
frontend/src/app/core/interceptors/error.interceptor.ts
frontend/src/app/core/interceptors/loading.interceptor.ts
frontend/src/app/core/services/address.service.ts
frontend/src/app/core/services/admin.service.ts
frontend/src/app/core/services/age-verification.service.ts
frontend/src/app/core/services/analytics.service.ts
frontend/src/app/core/services/api.service.ts
frontend/src/app/core/services/auth.service.ts
frontend/src/app/core/services/banner.service.ts
frontend/src/app/core/services/brand.service.ts
frontend/src/app/core/services/cart.service.ts
frontend/src/app/core/services/category.service.ts
frontend/src/app/core/services/idempotency.service.ts
frontend/src/app/core/services/inventory.service.ts
frontend/src/app/core/services/loading.service.ts
frontend/src/app/core/services/notification.service.ts
frontend/src/app/core/services/order.service.ts
frontend/src/app/core/services/payment.service.ts
frontend/src/app/core/services/product.service.ts
frontend/src/app/core/services/review.service.ts
frontend/src/app/core/services/search.service.ts
frontend/src/app/core/services/settings.service.ts
frontend/src/app/core/services/support.service.ts
frontend/src/app/core/services/user.service.ts
frontend/src/app/core/services/wishlist.service.ts
frontend/src/app/features/admin/admin.routes.ts
frontend/src/app/features/admin/admin-records.component.html
frontend/src/app/features/admin/admin-records.component.ts
frontend/src/app/features/admin/admin-records.ts
frontend/src/app/features/admin/analytics/overview/admin-analytics.component.ts
frontend/src/app/features/admin/banners/banner-list/admin-banners.component.ts
frontend/src/app/features/admin/categories/manage-subcategories/admin-taxonomy.component.ts
frontend/src/app/features/admin/dashboard/dashboard.component.html
frontend/src/app/features/admin/dashboard/dashboard.component.scss
frontend/src/app/features/admin/dashboard/dashboard.component.ts
frontend/src/app/features/admin/inventory/bulk-import/bulk-operations.component.ts
frontend/src/app/features/admin/inventory/stock-list/admin-stock.component.ts
frontend/src/app/features/admin/inventory/update-stock/stock-operation.component.ts
frontend/src/app/features/admin/products/edit-product/admin-product.component.html
frontend/src/app/features/admin/products/edit-product/admin-product.component.ts
frontend/src/app/features/admin/products/product-list/admin-products.component.ts
frontend/src/app/features/admin/regulations/state-restrictions/admin-regulations.component.ts
frontend/src/app/features/admin/settings/admin-profile/admin-profile.component.ts
frontend/src/app/features/admin/settings/store-settings/admin-settings.component.ts
frontend/src/app/features/auth/auth.routes.ts
frontend/src/app/features/auth/login/account-form.component.html
frontend/src/app/features/auth/login/account-form.component.ts
frontend/src/app/features/cart/cart.component.html
frontend/src/app/features/cart/cart.component.ts
frontend/src/app/features/categories/categories.routes.ts
frontend/src/app/features/categories/category-page/brand-index.component.ts
frontend/src/app/features/checkout/checkout.routes.ts
frontend/src/app/features/checkout/checkout-page/checkout.component.ts
frontend/src/app/features/customer/addresses/address-list/addresses.component.ts
frontend/src/app/features/customer/customer.routes.ts
frontend/src/app/features/customer/dashboard/customer-dashboard.component.ts
frontend/src/app/features/customer/my-reviews/my-reviews.component.ts
frontend/src/app/features/customer/notifications/customer-notifications.component.ts
frontend/src/app/features/customer/profile/customer-profile.component.ts
frontend/src/app/features/home/home.component.html
frontend/src/app/features/home/home.component.scss
frontend/src/app/features/home/home.component.ts
frontend/src/app/features/orders/order-details/order-details.component.html
frontend/src/app/features/orders/order-details/order-details.component.ts
frontend/src/app/features/orders/order-history/order-history.component.ts
frontend/src/app/features/orders/orders.routes.ts
frontend/src/app/features/products/all-products/catalog.component.html
frontend/src/app/features/products/all-products/catalog.component.ts
frontend/src/app/features/products/product-details/product-details.component.html
frontend/src/app/features/products/product-details/product-details.component.ts
frontend/src/app/features/products/product-reviews/review-fields.ts
frontend/src/app/features/products/products.routes.ts
frontend/src/app/features/products/recently-viewed/recently-viewed.component.ts
frontend/src/app/features/static-pages/about-us/info.component.ts
frontend/src/app/features/support/my-tickets/support.component.ts
frontend/src/app/features/wishlist/wishlist.component.html
frontend/src/app/features/wishlist/wishlist.component.ts
frontend/src/app/layouts/admin-layout/admin-layout.component.html
frontend/src/app/layouts/admin-layout/admin-layout.component.scss
frontend/src/app/layouts/admin-layout/admin-layout.component.ts
frontend/src/app/layouts/auth-layout/auth-layout.component.ts
frontend/src/app/layouts/customer-layout/customer-layout.component.ts
frontend/src/app/layouts/public-layout/public-layout.component.ts
frontend/src/app/models/address.model.ts
frontend/src/app/models/api-response.model.ts
frontend/src/app/models/banner.model.ts
frontend/src/app/models/brand.model.ts
frontend/src/app/models/cart.model.ts
frontend/src/app/models/category.model.ts
frontend/src/app/models/inventory.model.ts
frontend/src/app/models/notification.model.ts
frontend/src/app/models/order.model.ts
frontend/src/app/models/payment.model.ts
frontend/src/app/models/product.model.ts
frontend/src/app/models/review.model.ts
frontend/src/app/models/support.model.ts
frontend/src/app/models/user.model.ts
frontend/src/app/models/wishlist.model.ts
frontend/src/app/shared/components/admin-sidebar/admin-sidebar.component.ts
frontend/src/app/shared/components/age-verification/age-verification.component.ts
frontend/src/app/shared/components/banner-slider/banner-slider.component.ts
frontend/src/app/shared/components/breadcrumb/breadcrumb.component.ts
frontend/src/app/shared/components/category-card/category-card.component.ts
frontend/src/app/shared/components/chart-card/chart-card.component.ts
frontend/src/app/shared/components/confirmation-dialog/confirmation-dialog.component.ts
frontend/src/app/shared/components/data-table/data-table.component.ts
frontend/src/app/shared/components/empty-state/empty-state.component.ts
frontend/src/app/shared/components/error-message/error-message.component.ts
frontend/src/app/shared/components/filter-panel/filter-panel.component.html
frontend/src/app/shared/components/filter-panel/filter-panel.component.ts
frontend/src/app/shared/components/footer/footer.component.ts
frontend/src/app/shared/components/image-upload/image-upload.component.ts
frontend/src/app/shared/components/loading-spinner/loading-spinner.component.ts
frontend/src/app/shared/components/navbar/navbar.component.html
frontend/src/app/shared/components/navbar/navbar.component.scss
frontend/src/app/shared/components/navbar/navbar.component.ts
frontend/src/app/shared/components/notification-panel/notification-panel.component.ts
frontend/src/app/shared/components/pagination/pagination.component.ts
frontend/src/app/shared/components/product-card/product-card.component.ts
frontend/src/app/shared/components/product-grid/product-grid.component.ts
frontend/src/app/shared/components/product-slider/product-slider.component.ts
frontend/src/app/shared/components/quantity-selector/quantity-selector.component.ts
frontend/src/app/shared/components/rating-stars/rating-stars.component.ts
frontend/src/app/shared/components/record-form/record-form.component.html
frontend/src/app/shared/components/record-form/record-form.component.ts
frontend/src/app/shared/components/record-view/record-view.component.ts
frontend/src/app/shared/components/search-bar/search-bar.component.ts
frontend/src/app/shared/components/sidebar/sidebar.component.ts
frontend/src/app/shared/components/skeleton-loader/skeleton-loader.component.ts
frontend/src/app/shared/components/sort-dropdown/sort-dropdown.component.ts
frontend/src/app/shared/components/stock-badge/stock-badge.component.ts
frontend/src/app/shared/components/toast/toast.component.ts
frontend/src/app/shared/directives/click-outside.directive.ts
frontend/src/app/shared/directives/lazy-load.directive.ts
frontend/src/app/shared/directives/role-access.directive.ts
frontend/src/app/shared/pipes/date-format.pipe.ts
frontend/src/app/shared/pipes/price.pipe.ts
frontend/src/app/shared/pipes/stock-status.pipe.ts
frontend/src/app/shared/pipes/truncate.pipe.ts
frontend/src/app/shared/validators/age.validator.ts
frontend/src/app/shared/validators/confirm-password.validator.ts
frontend/src/app/shared/validators/password.validator.ts
frontend/src/app/shared/validators/phone.validator.ts
frontend/src/app/shared/workflow.ts
frontend/src/environments/environment.prod.ts
frontend/src/environments/environment.ts
frontend/src/index.html
frontend/src/main.ts
frontend/src/styles.scss
frontend/src/styles/_theme.scss
frontend/src/styles/_variables.scss
frontend/tsconfig.app.json
frontend/tsconfig.json
frontend/tsconfig.spec.json
README.md
testing/e2e/.gitignore
testing/e2e/admin.spec.ts
testing/e2e/authentication.spec.ts
testing/e2e/cart.spec.ts
testing/e2e/customer.spec.ts
testing/e2e/fixtures.ts
testing/e2e/inventory.spec.ts
testing/e2e/playwright.config.ts
testing/postman/winestore.postman_collection.json
```
