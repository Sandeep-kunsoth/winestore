# Winestore API

Base URL for local Postman requests is `http://127.0.0.1:5000`. Send JSON with `Content-Type: application/json`. Successful requests return `success`, `message`, and `data`. Validation and authorization errors use the same envelope with `success: false` and `data: null`.

## Endpoints

| Method and path | Credentials or JSON fields | Success |
| --- | --- | --- |
| `GET /api/health` | Public | `200` when MongoDB is connected |
| `POST /api/auth/register` | `fullName`, `email`, `mobileNumber`, `dateOfBirth`, `state`, `password`, `confirmPassword`, `termsAccepted` | `201` and a verification email |
| `POST /api/auth/login` | `email`, `password`, and CSRF headers | `200`, access token, safe user, role, redirect path, and refresh cookie |
| `POST /api/auth/refresh` | Refresh cookie and CSRF headers | `200` with rotated tokens |
| `POST /api/auth/logout` | CSRF headers and the refresh cookie if present | `200`, revokes the session and clears the cookie |
| `GET /api/auth/me` | Bearer access token | `200` with the signed-in user |
| `POST /api/auth/verify-email` | `token` | `200` after consuming the verification code |
| `POST /api/auth/resend-verification` | `email` | `200` with a generic response |
| `POST /api/auth/forgot-password` | `email` | `200` with a generic response |
| `POST /api/auth/reset-password` | `token`, `password`, `confirmPassword` | `200` and revocation of all sessions |
| `PATCH /api/auth/change-password` | Bearer access token, `currentPassword`, `newPassword`, `confirmPassword` | `200` and revocation of all sessions |
| `GET /api/users/profile` | Customer bearer access token | `200` with the account owner's profile |
| `PATCH /api/users/profile` | Customer bearer access token and at least one editable field | `200` with the updated profile |

Login, refresh, and logout require `Origin: http://localhost:4200` and `X-CSRF-Protection: 1` in development. The origin must match `FRONTEND_URL`. The refresh cookie is host-only, `HttpOnly`, `SameSite=Lax`, and scoped to `/api/auth`. It is `Secure` when `NODE_ENV=production`. A browser integration should keep the API and frontend on the same site and use credentialed requests. [OWASP guidance on custom CSRF headers](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html#employing-custom-request-headers-for-ajaxapi)

Profile updates allow `fullName`, `email`, `mobileNumber`, `dateOfBirth`, `state`, and `profileImage`. Use an HTTPS URL for `profileImage`, or `null` to clear it. Email, mobile, birth date, and state updates require `currentPassword`. Changing email revokes sessions and requires verification at the new address before sign-in. Indian mobile numbers are stored with `+91`. Birth dates use `YYYY-MM-DD`.

Typical errors are `400` for an invalid body or expired action code, `401` for invalid or revoked credentials, `403` for failed authorization or an unverified account, `409` for a duplicate email, and `429` for rate limits.

## Redacted JSON examples

### Register

```json
{
  "fullName": "Example Customer",
  "email": "customer@example.test",
  "mobileNumber": "[redacted]",
  "dateOfBirth": "[YYYY-MM-DD]",
  "state": "Example State",
  "password": "[redacted]",
  "confirmPassword": "[redacted]",
  "termsAccepted": true
}
```

```json
{"success":true,"message":"Account created. Verify your email to sign in.","data":null}
```

### Verify email, sign in, and refresh

```json
{"token":"[redacted verification code]"}
```

```json
{"email":"customer@example.test","password":"[redacted]"}
```

The login response below shows a shortened user object. Refresh returns the same data shape with a new access token and a new refresh cookie.

```json
{
  "success": true,
  "message": "Signed in.",
  "data": {
    "user": {"_id":"[redacted]","fullName":"Example Customer","role":"customer","emailVerified":true},
    "role": "customer",
    "redirectPath": "/",
    "accessToken": "[redacted]",
    "expiresIn": 900
  }
}
```

The administrator receives `role: "admin"` and `redirectPath: "/admin/dashboard"`. Both roles use the same login endpoint.

### Recover or change a password

Submit the account email for resend-verification or password recovery.

```json
{"email":"customer@example.test"}
```

Password recovery returns the same response whether the address is known or unknown.

```json
{"success":true,"message":"If the account is eligible, a reset email will be sent.","data":null}
```

Submit the emailed code to `/api/auth/reset-password`.

```json
{"token":"[redacted reset code]","password":"[redacted]","confirmPassword":"[redacted]"}
```

For an authenticated change, send the current password to `/api/auth/change-password`.

```json
{"currentPassword":"[redacted]","newPassword":"[redacted]","confirmPassword":"[redacted]"}
```

### Update a profile

```json
{"fullName":"Example Updated","profileImage":"https://example.test/profile.png"}
```

```json
{"success":true,"message":"Profile updated.","data":{"_id":"[redacted]","fullName":"Example Updated","role":"customer"}}
```

## Data and security

The user collection stores contact and profile details, a bcrypt password hash, active or blocked status, email verification status, verification and reset digests with expiry, refresh session digests with identifiers and expiry, last login, terms acceptance, and timestamps. Normalized emails are unique. A partial unique index on `role` enforces one administrator. [MongoDB partial indexes](https://www.mongodb.com/docs/manual/core/index-partial/)

Access JWTs expire after 15 minutes. Refresh JWTs expire after 7 days and rotate on use. Reuse of a valid superseded refresh token revokes that session. The server checks the stored session and account on protected requests. Email verification codes expire after 24 hours, and reset codes expire after 30 minutes. Both are single use.

Regional eligibility uses the account's date of birth and the India calendar date. A `StateRegulation` entry must have the normalized `state`, `verified: true`, `allowed: true`, and an integer `minimumAge`. Missing or unverified rules fail closed. The prototype ships without verified legal-age data. Registration and public catalog eligibility are independent of these rules. Alcohol orders and payments remain simulated.

## Local Postman workflow

1. Start MongoDB, open PowerShell in `backend`, run `npm.cmd run seed:admin`, then run `npm.cmd start`. The seeder reads `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your local configuration. Reruns preserve an existing administrator's password.
2. Set Postman `baseUrl` to `http://127.0.0.1:5000`. Call `GET {{baseUrl}}/api/health` and expect `200`.
3. Register a new customer. In local development without SMTP, open the matching message in `backend/logs/dev-mail` and use its code in verify-email. The outbox is local and Git-ignored. Keep mail codes and Postman secrets private.
4. Send login with the two CSRF headers above. Keep Postman's cookie jar enabled and use the same base URL throughout. Capture `data.accessToken` in a private local variable and supply it as Bearer authorization on `/auth/me` and `/users/profile`.
5. Call refresh without a body using the cookie jar and the same CSRF headers. Replace the local access token with the new one. Call logout with those headers and confirm the prior access token returns `401` from `/auth/me`.
6. Use forgot-password to obtain a new local mail code and send it to reset-password. Verify the code cannot be used again. Sign in as the seeded administrator and check the returned administrator role and redirect.

With SMTP configured, Nodemailer delivers verification and reset messages using the `SMTP_*` variables in `backend/.env.example`. Production requires SMTP for email delivery. SMTP delivery to a real mailbox requires valid provider credentials. [Nodemailer SMTP setup](https://nodemailer.com/smtp)

Run `npm.cmd test` from `backend` for the automated suite. It uses run-specific collections in `winestore_test_db` and cleans up those collections. The working development database is outside the test scope.

## Phase 4 catalog endpoints

Public requests require no credentials. Administrator requests require `Authorization: Bearer {{accessToken}}` from an administrator login. Route `:id` values are 24-character MongoDB ObjectIds. GET, PATCH and DELETE return `200` on success. POST returns `201`. Imports for local API testing are in `testing/postman/winestore.postman_collection.json` and `testing/postman/development.postman_environment.json`.

| Method and path | Access | Request and response |
| --- | --- | --- |
| `GET /api/products` | Public | Paginated catalog with optional search, filters and sort |
| `GET /api/products/search` | Public | Requires `q`. Other catalog filters and sort are optional. |
| `GET /api/products/featured` | Public | Paginated featured products |
| `GET /api/products/new-arrivals` | Public | Paginated products ordered by creation date, newest first |
| `GET /api/products/collections/indian` | Public | Paginated products with `countryOfOrigin: "IN"` through the derived collection field |
| `GET /api/products/collections/international` | Public | Paginated products in the derived international collection |
| `GET /api/products/:id` | Public | Product with catalog relationships and current availability |
| `GET /api/products/:id/related` | Public | Paginated products in the same category, excluding the original product |
| `GET /api/admin/products` | Administrator | Paginated products including inactive products, drafts and missing inventory |
| `GET /api/admin/products/:id` | Administrator | Product details with inventory initialization status and reserved stock |
| `POST /api/products` | Administrator | Create a product with JSON or multipart form data |
| `PATCH /api/products/:id` | Administrator | Update product attributes, publication or images with JSON or multipart form data |
| `DELETE /api/products/:id` | Administrator | Deactivate the product and retain its historical references |
| `PATCH /api/admin/products/:id/activate` | Administrator | Activate the product. The existing publication setting applies. |
| `PATCH /api/admin/products/:id/featured` | Administrator | JSON body with boolean `isFeatured` |
| `GET /api/categories` | Public | Active categories and visible product counts |
| `GET /api/categories/:id` | Public | Active category and visible product count |
| `GET /api/categories/:id/subcategories` | Public | Active subcategories in the requested active category |
| `GET /api/admin/categories` | Administrator | All categories and product counts |
| `POST /api/admin/categories` | Administrator | `name`, optional `description` and `isActive` |
| `PATCH /api/admin/categories/:id` | Administrator | Any editable category field |
| `DELETE /api/admin/categories/:id` | Administrator | Deactivate the category and hide its products from public results |
| `GET /api/subcategories` | Public | Active subcategories under active categories |
| `GET /api/subcategories/:id` | Public | Active subcategory and visible product count |
| `GET /api/admin/subcategories` | Administrator | All subcategories including inactive entries, with parent IDs and product counts |
| `POST /api/admin/subcategories` | Administrator | `name`, parent `category` ID and optional `isActive` |
| `PATCH /api/admin/subcategories/:id` | Administrator | Any editable subcategory field. Parent reassignment is available for empty subcategories. |
| `DELETE /api/admin/subcategories/:id` | Administrator | Deactivate the subcategory |
| `GET /api/brands` | Public | Active brands and visible product counts |
| `GET /api/brands/:id` | Public | Active brand and visible product count |
| `GET /api/admin/brands` | Administrator | All brands and product counts |
| `POST /api/admin/brands` | Administrator | `name` and optional `description`, `logo`, `countryOfOrigin`, `isActive` |
| `PATCH /api/admin/brands/:id` | Administrator | Any editable brand field. Use an HTTPS URL for `logo`, or `null` to clear it. |
| `DELETE /api/admin/brands/:id` | Administrator | Deactivate the brand |
| `GET /uploads/products/:filename` | Public | Approved image files and the bundled product placeholder |

### Search, filters and pagination

The following parameters apply to paginated product endpoints. Collection routes fix `collection`, related products fix `category`, and new arrivals fixes `sort` to `latest`.

| Parameter | Format |
| --- | --- |
| `q` | Up to 100 characters. Case-insensitive literal text across product name, SKU, description, brand, category and subcategory. |
| `category`, `subcategory`, `brand` | MongoDB ObjectId or slug |
| `collection` | `indian` or `international` |
| `countryOfOrigin` | Two-letter country code, such as `IN` or `FR` |
| `minPricePaise`, `maxPricePaise` | Inclusive non-negative integer paise bounds |
| `volumeMl` | Exact positive whole-millilitre volume |
| `classification` | `alcoholic` or `non-alcoholic` |
| `minRating` | Inclusive minimum rating from 0 through 5 |
| `inStock` | `true` when available stock is positive or `false` when it is zero |
| `sort` | `price-asc`, `price-desc`, `name-asc`, `name-desc`, `latest` (default), or `rating` |
| `page`, `limit` | `page` defaults to 1 and allows up to 10,000. `limit` defaults to 20 and allows up to 50. |
| `isActive`, `isPublished` | Optional `true` or `false` on the administrator product list |

`GET /api/products?category=wines&collection=indian&inStock=true&sort=price-asc&limit=10` returns `data.items` and `data.pagination`. A shortened item and pagination response follows.

```json
{
  "success": true,
  "message": "Products retrieved.",
  "data": {
    "items": [{
      "_id": "000000000000000000000001",
      "name": "Rainpost Cellars Cabernet Sauvignon",
      "sku": "WS-D-E5A96D7562E90BC0",
      "description": "Blackcurrant and cedar meet firm tannins in this dry red.",
      "images": [],
      "imageStatus": "omitted",
      "pricePaise": 119000,
      "averageRating": 0,
      "brand": {"name": "Rainpost Cellars", "slug": "rainpost-cellars"},
      "category": {"name": "Wines", "slug": "wines"},
      "subcategory": {"name": "Red Wine", "slug": "red-wine"},
      "originCollection": "indian",
      "stock": {"availableStock": 14, "inStock": true}
    }],
    "pagination": {"page": 1, "limit": 10, "total": 1, "totalPages": 1}
  }
}
```

### Product creation and updates

Replace the example IDs with IDs from the brand, category and subcategory endpoints. A product's subcategory must belong to its category. Creation accepts optional `sku` and `slug`. Omit them to let Winestore generate unique identifiers. Its SKU and slug remain stable during edits. Prices are integer paise and stock starts at zero. Use the dedicated inventory and pricing endpoints for later changes.

```json
{
  "name": "Demo Orchard Red Wine",
  "brand": "000000000000000000000002",
  "category": "000000000000000000000003",
  "subcategory": "000000000000000000000004",
  "countryOfOrigin": "IN",
  "stateOfOrigin": "Maharashtra",
  "volumeMl": 750,
  "alcoholPercentage": 12,
  "classification": "alcoholic",
  "description": "A fictional catalog example.",
  "pricePaise": 87900,
  "isPublished": false
}
```

PATCH accepts any subset of the product attributes, plus `isActive`, `isPublished`, `isFeatured`, `imageVerified` and `images`. The `pricePaise`, `sku` and `slug` fields are create-only. Public visibility requires an active, published product, initialized inventory and active catalog relationships. If inventory initialization fails on POST, the response is `503` and the administrator can find the draft in `/api/admin/products` and retry publication after meeting the photo and origin requirements. Creation and catalog mutations are recorded in the audit log.

Category, subcategory and brand slugs are generated from their names. Renaming retains the record ID and updates the slug. A category's subcategory slugs must be unique within that category. Taxonomy writes retain product references, and public results immediately reflect active status. A subcategory with any existing product reference cannot change parents. Public taxonomy counts reflect visible products. Administrator category and brand counts include drafts and inactive products.

### Product images

The JSON example creates a draft. For ordinary publication, provide a country of origin and an approved primary photo. Set `imageVerified=true` after checking packaging, volume and permission. Only the bundled fictional demo supports `imageStatus: "omitted"` and `images: []` on a published row. Clients cannot assign `catalogSource` or `imageStatus`. The storefront renders the demo's brand, variety and country as text when there is no photo.

Send `multipart/form-data` to POST `/api/products` or PATCH `/api/products/:id`. Use a part named `images` for each JPEG, PNG or WebP file, plus regular form fields for product attributes. Files must decode as their declared format and be 5 MiB or smaller. Each product allows five images. New images append to the existing images by default. The first uploaded image replaces the default placeholder. To select which images to keep, send `images` as a JSON array in a text part alongside the file parts, or send a JSON PATCH with the array. Send `{"images":[]}` to remove the existing uploads and use the bundled placeholder.

Uploaded images use generated filenames. Public URLs are relative to the API origin, for example `http://127.0.0.1:5000/uploads/products/placeholder.svg`. The served SVG is the bundled placeholder. Uploaded files are decoded and re-encoded as a supported raster format.

### Catalog errors

| Status | Meaning |
| --- | --- |
| `400` | Invalid ID, parameters, fields, taxonomy references, image type, image size, or image count |
| `401` | Missing, expired, invalid or revoked administrator access token |
| `403` | The signed-in account lacks administrator access or is blocked or unverified |
| `404` | Missing resource or a product or taxonomy record outside the public catalog |
| `409` | Duplicate identifier, concurrent edit, or attempted reparenting of a subcategory with existing products |
| `415` | Unsupported request body media type |
| `429` | Request rate limit reached |
| `503` | MongoDB is unavailable or product staging could not finish |

```json
{"success":false,"message":"A record already exists with the same unique identifier.","data":null}
```

## Phase 5 inventory and pricing

Every endpoint in this section requires an administrator bearer access token. Every mutation requires an `Idempotency-Key` header. Reads and CSV preview can run without a key. `productId` and `id` are product ObjectIds, including on routes that return or update an inventory document.

| Method and path | Behavior |
| --- | --- |
| `GET /api/admin/inventory` | Paginated inventory with product, brand, category, available and reserved units, threshold, and status |
| `GET /api/admin/inventory/summary` | Dashboard totals, category distribution, and five recent adjustments and price changes |
| `GET /api/admin/inventory/low-stock` | Paginated inventory with low stock |
| `GET /api/admin/inventory/out-of-stock` | Paginated inventory with zero available stock |
| `GET /api/admin/inventory/history` | Paginated stock adjustment history across products |
| `GET /api/admin/inventory/:productId` | Inventory for one product |
| `GET /api/admin/inventory/:productId/history` | Paginated adjustment history for one product |
| `PATCH /api/admin/inventory/:productId/adjust` | Adjust available stock |
| `PATCH /api/admin/inventory/:productId/threshold` | Set a low-stock threshold |
| `PATCH /api/products/:id/stock` | Alternate route for the same stock adjustment operation |
| `PATCH /api/products/:id/price` | Set one product's price |
| `GET /api/admin/products/:id/price-history` | Paginated price changes for one product |
| `POST /api/admin/inventory/bulk-adjust` | Apply a JSON or CSV batch of stock adjustments |
| `POST /api/admin/inventory/import/preview` | Validate a CSV and calculate proposed stock changes |
| `POST /api/admin/inventory/import` | Validate and apply a CSV of stock adjustments |
| `PATCH /api/admin/products/bulk-price` | Apply a JSON or CSV batch of price changes |

Inventory lists accept `page`, `limit`, `q`, `category`, `brand`, `isActive`, and `status`. Search `q` by literal product name, SKU, category name, or brand name. Supply a slug or ObjectId for category or brand. Values for `status` are `in-stock`, `low-stock`, and `out-of-stock`. The named low-stock and out-of-stock routes fix the status filter. Pages default to 20 rows, with a maximum of 50. Global adjustment history accepts `productId` and `adjustmentType`. The product-specific history fixes the product filter. Both histories accept the same pagination parameters and return `{items, pagination}`. History includes the actor, operation ID, before and after values, reason, and timestamp. Stock history also includes SKU, type, and signed adjustment.

### Single-product requests

| Operation | JSON body example |
| --- | --- |
| Adjust stock | `{"adjustmentType":"restock","quantity":12,"reason":"Received demo stock"}` |
| Set threshold | `{"lowStockThreshold":5,"reason":"Set alert level for the fixture"}` |
| Set price | `{"pricePaise":79900,"reason":"Catalog price revision"}` |

`restock` and `returned` increase available stock. `reduction` and `damaged` subtract from it. `correction` sets the absolute available quantity and accepts zero. Other adjustment quantities must be positive whole numbers. Reserved units stay intact. Only `restock` updates the last-restocked timestamp. Thresholds, stock quantities, and prices use safe integers from 0 through 9,007,199,254,740,991. Prices are stored in paise. A request that would leave the edited value unchanged or draw more than available stock returns `409`. Order snapshots retain the prices captured when they were created.

Mutation responses include `operationId`, `product`, `sku`, `administrator`, `action`, `previousValue`, `updatedValue`, `reason`, and `createdAt`. Stock results also include `adjustmentType` and `adjustmentQuantity`.

Public products include `stock.status`, `stock.availableStock`, and `stock.inStock`. `out-of-stock` means zero available. `low-stock` means positive available stock at or below the threshold. `in-stock` as a status means above the threshold. The existing boolean `stock.inStock` and catalog `inStock` filter still indicate any positive availability. Public prices, filters and sorting use the current catalog price.

### Bulk and CSV requests

Send JSON with a `rows` array or send one UTF-8 CSV in the `file` part of `multipart/form-data`. The preview and import routes expect multipart CSV. Inventory rows use `sku`, `adjustmentType`, `quantity`, and `reason`. Price rows use `sku`, `pricePaise`, and `reason`. CSV accepts 1–100 data rows and up to 256 KiB. The parser supports quoted values, commas inside quotes, and an optional UTF-8 byte-order mark. Files are processed in memory. The first row declares the columns.

```csv
SKU,Adjustment type,Quantity,Reason
DEMO-IW-001,restock,12,"Counted stock, shelf A"
DEMO-IW-002,correction,4,Verified count
```

```csv
SKU,PricePaise,Reason
DEMO-IW-001,79900,Catalog price revision
```

```json
{"rows":[{"sku":"DEMO-IW-001","adjustmentType":"restock","quantity":12,"reason":"Counted stock"}]}
```

Preview returns `valid` and row results with proposed previous and updated quantities. Applying a batch validates every row before the first mutation. Duplicate SKUs, missing products, and invalid proposed changes return `422` with per-row errors. A batch that completes with runtime failures returns `207`, `success: false`, and individual `applied`, `failed`, and `retryable` results. Rows that were applied retain their results and history. Created bulk and import audit entries link to the row-level operations by `batchOperationId`.

### Idempotency, concurrency, and errors

Use a new key for each intended change. A key is scoped to the administrator and accepts 1–120 letters, digits, dots, underscores, colons and hyphens, beginning with a letter or digit. Retries of the same normalized request replay the recorded outcome. Different request content, product, or operation type with the same key returns `409`. The two stock adjustment routes share the same operation and replay key. Batch row order is significant and replay protects each row individually.

Concurrent updates use MongoDB conditional writes against the current document version. A successful response follows durable history and audit writes. A `503` or retryable batch row can indicate an applied change awaiting history. Retry the same request with the same key. The maintenance job also completes staged events and resumes accepted batches after a restart. A batch is applied row by row. Earlier accepted rows can remain applied when another row fails.

| Status | Meaning |
| --- | --- |
| `400` | Invalid field, quantity, identifier, CSV, row shape, or missing or invalid idempotency key |
| `401` / `403` | Missing or invalid session / account lacks administrator access |
| `404` | Product or inventory record unavailable |
| `409` | Changed key reuse, insufficient stock, no-op update, or stock overflow |
| `413` / `415` | CSV exceeds the size limit / unsupported request media type |
| `422` | Batch or preview preflight failed. Zero rows were applied. |
| `207` | At least one row failed or is retryable after preflight. See row results. |
| `429` / `503` | Request rate limit / storage or operation temporarily unavailable |

### Dashboard response example

The dashboard sums available plus reserved units. `inventoryValuePaise` is the sum of those units multiplied by the corresponding current catalog prices. It is a decimal string for exact arithmetic. Unit totals are JSON numbers when safe and decimal strings at larger values. The three stock-status counts exclude products that lack inventory. The dashboard includes those products in `totalProducts` and `productsWithoutInventory`.

```json
{
  "success": true,
  "message": "Inventory summary retrieved.",
  "data": {
    "totalProducts": 3,
    "activeProducts": 2,
    "productsWithoutInventory": 0,
    "totalStockUnits": 12,
    "totalAvailableUnits": 10,
    "totalReservedUnits": 2,
    "inStockProducts": 1,
    "lowStockProducts": 1,
    "outOfStockProducts": 1,
    "inventoryValuePaise": "109000",
    "categoryDistribution": [{"category":{"_id":"000000000000000000000003","name":"Wines"},"products":3,"availableUnits":10,"reservedUnits":2,"totalStockUnits":12}],
    "recentAdjustments": [],
    "recentPriceChanges": []
  }
}
```

## Phase 6 customer operations

Use a verified customer's `Authorization: Bearer {{accessToken}}` for the routes below. The public product review list is open to guests. IDs in paths and request bodies are MongoDB ObjectIds. Lists that accept `page` and `limit` use the shared `{items, pagination}` response. Requests use the existing `success`, `message`, and `data` envelope. Customer responses use `Cache-Control: no-store`.

| Method and path | Behavior |
| --- | --- |
| `GET /api/users/dashboard` | Profile summary, cart line count, wishlist count, recent demo orders, order status counts, addresses, unread notification count, recent products, and support status counts |
| `GET /api/users/profile` | Customer profile |
| `PATCH /api/users/profile` | Edit permitted fields. Changes to email, mobile, birth date, or state require the current password. |
| `DELETE /api/users/profile` | Reauthenticate, deactivate the account, and revoke all sessions. Historical records are retained. |
| `GET /api/cart` | Product lines with current prices, quantities and availability |
| `POST /api/cart/items` | Add a quantity or increase an existing line |
| `PATCH /api/cart/items/:id` | Replace the line quantity using its product ID |
| `DELETE /api/cart/items/:id` | Remove a line using its product ID |
| `DELETE /api/cart` | Clear the cart |
| `GET /api/wishlist` | Wishlist with current prices and availability |
| `POST /api/wishlist/items` | Add a product. Repeating an entry preserves a single copy. |
| `DELETE /api/wishlist/items/:id` | Remove a wishlist entry using its product ID |
| `DELETE /api/wishlist` | Clear the wishlist |
| `GET /api/addresses` | Saved addresses |
| `GET /api/addresses/:id` | One saved address |
| `POST /api/addresses` | Create a saved address |
| `PATCH /api/addresses/:id` | Edit a saved address |
| `DELETE /api/addresses/:id` | Remove a saved address |
| `PATCH /api/addresses/:id/default` | Assign the default address |
| `POST /api/orders/demo/preview` | Calculate a demonstration checkout preview |
| `POST /api/orders/demo` | Record an idempotent demonstration order and payment outcome |
| `GET /api/orders` | Paginated demonstration orders owned by the customer |
| `GET /api/orders/:id` | Demonstration order and snapshots |
| `GET /api/orders/:id/tracking` | Simulated status history |
| `POST /api/orders/:id/cancel` | Idempotently cancel a pending or confirmed demonstration order |
| `GET /api/orders/:id/invoice` | JSON demonstration invoice with a commercial-use restriction |
| `GET /api/payments/:id` | Simulated payment and event history. `:id` is the owned order's ObjectId. |
| `GET /api/products/:id/reviews` | Paginated published reviews for a public product |
| `POST /api/products/:id/reviews` | Submit one review for the product |
| `PATCH /api/reviews/:id` | Edit an owned review |
| `DELETE /api/reviews/:id` | Withdraw an owned review |
| `GET /api/users/reviews` | Paginated reviews owned by the customer |
| `GET /api/users/recently-viewed` | Up to 20 unique, currently visible products, newest viewed first |
| `POST /api/users/recently-viewed/:productId` | Record a view and move the product to the front |
| `DELETE /api/users/recently-viewed` | Clear viewing history |
| `GET /api/notifications` | Paginated customer notifications |
| `GET /api/notifications/unread-count` | Unread count |
| `PATCH /api/notifications/:id/read` | Mark one notification read |
| `PATCH /api/notifications/read-all` | Mark all current customer notifications read |
| `DELETE /api/notifications/:id` | Dismiss a notification |
| `GET /api/support/tickets` | Paginated ticket summaries |
| `GET /api/support/tickets/:id` | Owned ticket with conversation history |
| `POST /api/support/tickets` | Open a support ticket |
| `POST /api/support/tickets/:id/reply` | Append a reply to a ticket that remains open for replies |
| `PATCH /api/support/tickets/:id/close` | Close an owned ticket |

### Customer request bodies

| Request | JSON example |
| --- | --- |
| Add a cart line | `{"productId":"{{productId}}","quantity":2}` |
| Set the cart line quantity | `{"quantity":3}` |
| Save a wishlist product | `{"productId":"{{productId}}"}` |
| Edit a profile | `{"fullName":"Fictional Example","mobileNumber":"9876543210","currentPassword":"{{customerPassword}}"}` |
| Deactivate a profile | `{"currentPassword":"{{customerPassword}}"}` |
| Set or clear the profile image | `{"profileImage":"https://example.test/avatar.png"}` or `{"profileImage":null}` |
| Create an address | `{"recipientName":"Fictional Recipient","phoneNumber":"9876543210","line1":"Fixture Street","line2":"","landmark":"Fixture Landmark","city":"Fixture City","state":"Fictional Test Territory","postalCode":"123456","addressType":"home","isDefault":true}` |
| Edit an address | `{"addressType":"work","city":"Updated Fixture City"}` |
| Submit a review | `{"rating":5,"title":"Fictional example","comment":"Demo catalog review."}` |
| Edit a review | `{"rating":4}` |
| Open a ticket | `{"subject":"Demo order question","category":"order","message":"Please explain the simulated order status."}` |
| Reply to a ticket | `{"message":"Adding a fictional example for context."}` |

Cart writes use positive integer quantities, existing public catalog prices, and current available stock. The cart's `itemCount` and dashboard's `cartItemCount` count distinct product lines. Each cart line has its own `quantity`, exact `lineTotalPaise`, and `available` flag. Cart writes leave inventory unchanged. Alcoholic cart additions and quantity updates require existing account eligibility. A discontinued product can remain removable with `product: null`. Wishlist entries use the same current catalog projection and remain removable when unavailable.

Address type is `home`, `work`, or `other`. Mobile numbers normalize to `+91`, and PINs use six digits with a nonzero first digit. `isDefault` is allowed on creation. Use the default endpoint to switch an existing address. Profile email changes still trigger the existing verification and session revocation. Password changes continue through `/api/auth/change-password`.

Review ratings are integers from 1 through 5. Review and support text reject HTML markup. A newly submitted plain-text review is published, and moderation status is server-controlled. Ratings use only published, non-withdrawn reviews. Review withdrawal retains the uniqueness record and moderation state. A confirmed, paid demo order for the product can give a review a `verifiedDemoOrder` marker. Ticket categories are `account`, `order`, `product`, `technical`, and `other`. Ticket status is server-controlled, and closed tickets reject new replies. Customer notification reads are scoped to the owner and exclude administrator stock alerts.

### Demonstration checkout, cancellation and payment

Preview and order creation require `DEMO_CHECKOUT_ENABLED=true` in `development` or `test`. They use the seeded fictional catalog identity, the verified customer's existing age and region check, and a verified rule for the selected owned address's state. The saved address is used to check the destination state. The recorded address replaces the recipient, phone, street, city, and PIN with server-generated synthetic values. The isolated `test:phase6` suite supplies a verified fictional territory for successful scenarios. The shipped development regional rules remain unverified.

| Request | JSON example |
| --- | --- |
| Checkout preview | `{"addressId":"{{addressId}}"}` |
| Demo checkout | `{"addressId":"{{addressId}}","paymentOutcome":"success"}` |
| Cancel demo order | `{"reason":"Fictional demonstration cancellation"}` |

Use an `Idempotency-Key` header for create and cancel. A replay returns the same order identity and current order state. Reusing a key for different input returns `409`. A failed payment yields a closed demonstration order with `status: "cancelled"` and `paymentStatus: "failed"`, preserving the cart and stock. Success reserves stock and yields a confirmed, paid demonstration order. A pending payment reserves stock and remains pending. Cancellation releases the simulated reservation. A paid amount greater than zero gets one simulated refund. Pending and zero-amount payments are voided. There are no external payment, shipping or fulfillment operations. Order and invoice totals come from immutable price snapshots using integer paise.

```json
{
  "success": true,
  "message": "Demonstration order recorded.",
  "data": {
    "_id": "000000000000000000000006",
    "orderId": "DEMO-000000000000000000000006",
    "demonstration": true,
    "mode": "simulated",
    "status": "confirmed",
    "paymentStatus": "paid",
    "totalPaise": 79900,
    "currency": "INR"
  }
}
```

| Status | Meaning |
| --- | --- |
| `400` | Invalid input, quantity, PIN, rating, ID, or idempotency key |
| `401` | Missing or revoked access token, or failed reauthentication |
| `403` | Role, verification, account or regional check failed, or demo checkout is disabled |
| `404` | Resource is absent from the caller's account or public catalog |
| `409` | Unavailable catalog item or quantity, duplicate review, conflicting key, concurrent edit, cancelled order, or closed ticket |
| `415` | Unsupported request body format |
| `429` | Request rate limit reached |
| `503` | Database unavailable or a durable order step still needs recovery. Retry the same order mutation and key. |

## Phase 7 administrator dashboard and operations

Every `/api/admin` endpoint requires an active administrator access token in `Authorization: Bearer {{accessToken}}`. Use MongoDB ObjectIds in resource paths. Customer profile, catalog, inventory, and demo order routes from earlier phases remain listed in their respective sections. `GET /api/banners` and `GET /api/settings/public` are public. An administrator uses the existing `/api/notifications` routes with their own access token to read, count, mark read, or dismiss their alerts. Customer tokens continue to see only their own notifications.

Paths in each row are relative to the prefix. `GET` collection routes ordinarily return `data.items` and `data.pagination`. Detail and mutation routes return the resource in `data`. Summary and analytics responses return named metrics and arrays. CSV export routes return `text/csv` attachments.

| Prefix | Routes |
| --- | --- |
| `/api/admin` | `GET /dashboard` |
| `/api/admin/users` | `GET /`, `/:id`, `/:id/orders`, `/:id/reviews`, `/:id/support`. `PATCH /:id/block`, `/:id/unblock`. |
| `/api/admin/orders` | `GET /`, `/summary`, `/:id`. `PATCH /:id/status`. `POST /:id/cancel`. |
| `/api/admin/payments` | `GET /`, `/summary`, `/:id`. `POST /:id/refund`, `/:id/void`. |
| `/api/admin/reviews` | `GET /`, `/summary`, `/:id`. `PATCH /:id/approve`, `/:id/reject`, `/:id/hide`. |
| `/api/admin/banners` | `GET /`, `/:id`. `POST /`. `PATCH /:id`, `/:id/status`, `/reorder`. `DELETE /:id`. |
| `/api/admin/analytics` | `GET /overview`, `/products`, `/inventory`, `/customers`, `/orders`, `/revenue`. |
| `/api/admin/reports` | `GET /`, `/export`. |
| `/api/admin/support/tickets` | `GET /`, `/summary`, `/:id`. `POST /:id/reply`. `PATCH /:id/status`. |
| `/api/admin/settings` | `GET /`, `PATCH /`. |
| `/api/admin/regulations` | `GET /`, `/:id`. `POST /`. `PATCH /:id`. |
| `/api/admin/auditlogs` | `GET /`, `/:id`, `/export`. |
| `/api/admin/profile` | `GET /`, `PATCH /`. Use `PATCH /api/auth/change-password` for password changes. |
| `/api` | `GET /banners`, `GET /settings/public`. |
| `/uploads/banners` | `GET /:filename` for a validated banner image or the bundled placeholder. |

### Filters, paging, and report windows

Paged endpoints accept `page` and `limit`. The default limit is 20, and the maximum is 50. Filterable administrator collections accept optional `from` and `to` in `YYYY-MM-DD` format, inclusive in UTC. Date filtering uses resource creation dates except analytics revenue, which uses the timestamp of each payment or refund event.

| Area | Additional query parameters |
| --- | --- |
| Customers | `q` is literal search across name, email, mobile, and state. `status` is `active`, `blocked`, or `deactivated`. `sort` is `newest`, `oldest`, `name-asc`, or `name-desc`. |
| Orders | `q` for a literal order-number search, exact `orderId` for the demo order reference, `customer` ObjectId, `status`, and `paymentStatus`. |
| Payments | `q` for a literal payment-reference search, exact `paymentId`, `order` ObjectId, and `status`. |
| Reviews | `status` is `pending`, `published`, `rejected`, or `hidden`. `rating` is an exact integer 1–5. `product` is an ObjectId. |
| Support | `status` is `open`, `in_progress`, `resolved`, or `closed`. `category` is `account`, `order`, `product`, `technical`, or `other`. |
| Audit logs | Exact `action`, exact `targetType`, and `operationId` ObjectId. Export supports the same filters and up to 5,000 audit rows. |
| Dashboard, analytics, reports | `period` is `daily`, `weekly`, `monthly`, or `custom`. Weeks start Monday in UTC. A custom report requires both dates. Defaults cover the latest 30 UTC days including today, with a 366-day maximum. Reports accept `type` of `overview`, `products`, `inventory`, `customers`, `orders`, or `revenue`. |

Analytics series contain dated observations and use the selected period's buckets. Customers, orders and simulated revenue include comparisons to the immediately preceding range of the same length. Category and origin charts reflect the current catalog. The recently viewed ranking counts customer histories that still contain a product. The review ranking counts published reviews in the requested window. Inventory trends count recorded transitions into low-stock and out-of-stock states. Historical low-stock transitions require a threshold snapshot in the movement record. Empty series remain empty.

### Request bodies and administrative behavior

| Mutation | JSON example |
| --- | --- |
| Block customer | `{"reason":"Fixture account investigation"}` |
| Unblock customer | `{"reason":"Fixture account review complete"}` or `{}` |
| Advance simulated order | `{"status":"processing","reason":"Advance the demonstration state"}` |
| Cancel simulated order | `{"reason":"Fixture order cancellation"}` |
| Simulated partial refund | `{"amountPaise":200,"reason":"Fixture refund"}` |
| Void pending simulated payment | `{"reason":"Fixture void"}` |
| Approve, reject, or hide a review | `{"reason":"Fixture moderation decision"}`. Approval also accepts `{}`. |
| Create banner | `{"title":"Demo catalog","subtitle":"Fictional academic content","imageAlt":"Demo catalog illustration","linkPath":"/products","displayPosition":"hero","displayOrder":1,"isActive":true}` |
| Edit banner schedule | `{"startsAt":"2026-12-09T10:00:00Z","endsAt":"2026-12-31T10:00:00Z"}`. Use `null` to clear a boundary. |
| Banner status and reorder | `{"isActive":false}` and `{"items":[{"id":"{{bannerId}}","displayOrder":2}]}`, respectively. |
| Reply to a support ticket | `{"message":"Fictional support response."}` |
| Change ticket status | `{"status":"resolved","reason":"Fixture support follow-up"}` |
| Update settings | `{"storeName":"Winestore Demo","storeDescription":"Academic catalog","supportEmail":"support@example.test","publicAnnouncement":"Fictional content","homepage":{"showBanners":true},"lowStock":{"defaultThreshold":5,"alertsEnabled":true},"featureFlags":{"reviewModerationRequired":true}}` |
| Create or update a draft regional rule | `{"state":"Fictional Draft Territory","allowed":false,"source":"https://example.test/draft","notes":"Fictional draft without verification"}`. `state` is create-only. |
| Update the administrator profile | `{"fullName":"Fictional Administrator","profileImage":"https://example.test/avatar.png","currentPassword":"{{adminPassword}}"}` |

Order status, cancellation, refund and void requests require `Idempotency-Key`. Customer block and unblock accept the same header for replay protection. A key may be reused for the same request. Changed input with a used key returns `409`. Blocking immediately revokes sessions and removes an outstanding password reset challenge. Unblocking requires a new sign-in. Admin profile changes require the administrator's current password and accept only name and profile image changes.

An already-paid or partially refunded demo order advances from `confirmed` to `processing`, then to `shipped` or `delivered`, or from `shipped` to `delivered`. All labels describe a simulation. The `delivered` transition consumes only that order's existing simulated reservation. Cancellation can release a reservation up to and including the `shipped` label and refunds the remaining refundable balance of a captured demo payment. A void cancels a pending demo order and releases its reservation. Standalone refunds update only the simulated payment, and `amountPaise` must be positive and at most the remaining captured amount. Checkout retains the environment guard and existing eligibility checks, including the production restriction.

Banner images can be submitted as one multipart file in the `image` field, with the other fields sent as text. Limits are 5 MiB and one decoded JPEG, PNG, or WebP per upload. Blank banners use the bundled placeholder. Links accept internal paths only. The positions are `hero`, `featured`, and `announcement`. Scheduled visibility starts inclusively and ends exclusively. Reorders validate all submitted IDs before applying up to 50 entries, and each changed entry is saved and audited separately.

Settings also accept `contactInformation`, HTTPS `storeLogo`, `maintenanceMode`, INR `currency`, integer `defaultDeliveryChargePaise`, `homepage.showFeatured`, `homepage.showNewArrivals`, `featureFlags.catalogEnabled`, `featureFlags.reviewsEnabled`, `featureFlags.supportEnabled`, and `notificationPreferences` with `stock`, `customerRegistrations`, `orders`, `reviews`, `support`, and `security`. Homepage visibility and maintenance values are public presentation configuration. The stock threshold default applies to newly initialized inventory. The public projection excludes private preferences and operational settings.

Regional draft edits allow `minimumAge`, `effectiveFrom`, and `effectiveUntil` in addition to the fields shown above. Use UTC timestamps for effective dates. Substantive changes clear verification, while prior verification metadata remains available for audit. The API never sets verification flags or metadata. Support transitions permit `open` to move to `in_progress`, `resolved`, or `closed`, `in_progress` to move to `resolved` or `closed`, and `resolved` to move back to `in_progress` or to `closed`. Closed tickets stay closed. Review moderation keeps the customer rating and content and records each decision. With required moderation enabled, customer edits to published reviews return them to `pending`.

### Dashboard sample

The example uses the bundled demo catalog with no recorded demo sales. Current inventory, product totals, and origin and category charts exclude archived products. The dashboard counts active taxonomy entries. Older inventory and order history retain their original product IDs. The complete response also includes order status and category distributions, the reporting window, notification and support counts, and recent audit entries. Monetary aggregates are decimal strings in exact integer paise.

```json
{
  "success": true,
  "message": "Administrator dashboard retrieved.",
  "data": {
    "products": {"total":198,"active":198,"inactive":0},
    "customers": {"total":0,"active":0,"blocked":0,"deactivated":0,"newRegistrations":0},
    "catalog": {"categories":5,"subcategories":28,"brands":62},
    "inventory": {"availableUnits":4488,"reservedUnits":0,"lowStockProducts":13,"outOfStockProducts":6},
    "orders": {"mode":"simulated","total":0,"pending":0,"processing":0,"completed":0,"cancelled":0},
    "simulatedFinances": {"mode":"simulated","currency":"INR","simulatedRevenuePaise":"0","simulatedRefundsPaise":"0","simulatedNetPaise":"0"},
    "pendingReviews":0,"openSupportTickets":0,"unreadNotifications":17,"recentActivities":[]
  }
}
```

| Status | Meaning |
| --- | --- |
| `400` | Invalid filter, range, ID, body, image, amount, date, or idempotency key |
| `401` | Access token missing, invalid or revoked, or reauthentication failed |
| `403` | Active administrator role required, or attempted administrator self-block |
| `404` | Resource absent from the requested management scope |
| `409` | Conflicting key, invalid state transition, excessive refund, duplicate identifier, or stale update |
| `415` | Unsupported request encoding |
| `429` | Request rate limited |
| `503` | Storage unavailable or a durable operation is still being recovered |

### Backend endpoint inventory for Angular

The full method and path inventories are in [Accounts and health](#endpoints), [Catalog and taxonomy](#phase-4-catalog-endpoints), [Inventory and pricing](#phase-5-inventory-and-pricing), [Customer workflows](#phase-6-customer-operations), and [Administrator operations](#phase-7-administrator-dashboard-and-operations). The Postman collection contains matching requests organized by feature. The frontend can use the JSON envelope for ordinary APIs and handle `text/csv` exports and the two image URL prefixes as file responses.

See the [Phase 8 frontend integration checklist](frontend-integration.md) for Angular routes and their corresponding methods. The development Angular proxy keeps requests same-origin at `http://localhost:4200`, forwards `/api` and `/uploads` to the API, and preserves the browser origin used for cookie operations.

| Access | Route families |
| --- | --- |
| Public | Health, account registration and verification flows, product browse/search, category/subcategory/brand reads, published product reviews, banners, public settings, and images |
| Verified customer | Own profile and dashboard, cart, wishlist, saved addresses, simulated orders and payment reads, owned reviews, recently viewed products, notifications, and support |
| Administrator | Dashboard, catalog and taxonomy mutations, inventory and prices, customer account control, simulated orders and payments, review moderation, banners, analytics and reports, support, settings, regional drafts, audit logs, notifications, and administrator profile |

## Phase 10 AI endpoints

Express uses the existing response envelope. Angular sends requests only to Express. Search and anonymous chat are rate-limited. Every administrator endpoint requires a valid administrator bearer session. The service flag is disabled by default.

| Method and Express path | Access and response |
| --- | --- |
| `GET /api/products/semantic-search` | Public. Accepts the same catalog query, filters, sort and pagination as regular search. Returns `items`, `pagination`, and `mode` equal to `semantic` or `keyword`. Semantic matches include a relevance score. |
| `GET /api/ai/status` | Public. Returns `enabled`, `available`, and optional model readiness flags. |
| `POST /api/ai/chat` | Public with `{ "message": "..." }` up to 500 characters. Returns `answer`, `matched`, and a website source title and path. Optional Mongo order `orderId` requires an authenticated owning customer and returns the simulated status from Express only. |
| `GET /api/admin/ai/status` | Administrator. Returns model readiness. |
| `GET /api/admin/ai/forecast/summary` | Administrator. Returns represented catalog estimates by day, totals for 7, 14 and 30 days, prediction date, model metadata and daily holdout uncertainty information. |
| `GET /api/admin/ai/forecast/:productId` | Administrator. Uses an existing Mongo product ID and adds the product-level estimates and daily uncertainty bands. Returns 404 if that SKU has no training history. |
| `POST /api/admin/ai/sentiment/analyze` | Administrator. Accepts `{ "text": "..." }` up to 2,200 characters and returns one label with model metadata. |
| `GET /api/admin/ai/sentiment/summary` | Administrator. Returns the three class counts for text in the most recent 200 published, non-withdrawn reviews, plus model test metrics. |
| `GET /api/admin/ai/sentiment/reviews` | Administrator. Paginated published review IDs, titles and sentiment labels. Textless reviews receive a null label. |
| `GET /api/ai/internal/catalog` | Python service token. Returns the approved fields for visible catalog indexing. |

FastAPI exposes `GET /health` for liveness and capability status and `GET /ready` as the hosting health check. Readiness requires credentials and the trusted help, forecast and sentiment artifacts. A catalog refresh may finish after readiness. The inference routes require the shared `X-AI-Service-Token` header. They are `POST /v1/search` with `query`, `POST /v1/chat` with `message`, `GET /v1/forecast/summary`, `GET /v1/forecast/:sku`, `POST /v1/sentiment` with `texts`, and `GET /v1/sentiment/metadata`. Express limits upstream response bodies to 2 MB. Invalid input receives a generic validation error. Express returns keyword results if semantic inference fails, and a service-unavailable error for the other AI operations.

The supported [Winestore Postman collection](../testing/postman/winestore.postman_collection.json) includes the public and administrator AI gateway requests. Set authorization values in a private environment.
