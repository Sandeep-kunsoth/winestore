# Winestore data model and seeding

Winestore uses `winestore_db` for local development. The backend models use integer paise for INR and keep available and reserved quantities in `inventories`. An Indian collection filter selects products whose origin is `IN`. The international filter selects the other origins. Each SKU maps to a single product document.

The [schema reference](../database/schema-design.md) lists every collection, field, relationship, constraint and index. The [collection and index installer](../database/indexes.js) uses the definitions in `backend/models` and is called by `seed:all`.

## Relationships

Catalog pagination reuses the product, taxonomy, inventory and review indexes. For pages sorted by name, price or date, the query calculates review averages after selecting the page. For minimum-rating filters and rating sort, it calculates those values before pagination so totals and ordering use current published reviews.

- A category has many subcategories and products. A brand and subcategory can each have many products. Each product has one inventory and may have many inventory adjustments and reviews.
- A customer has one cart and wishlist and may have many addresses, reviews, orders and support tickets. Notifications belong to a user. Cart items, wishlist entries and order lines refer to products. Order lines also store the product name, SKU, volume, quantity and unit price captured when the order was placed.
- Each order can have one simulated payment with embedded simulated refunds. Orders store a delivery address snapshot, status history and cancellation details. Inventory logs and audit logs refer to administrators. Support replies, regulation verification and settings updates retain their actor references where applicable.

## Load the demonstration data

From `backend`, configure the existing administrator seed variables in `.env`. Use the following command with local MongoDB running.

```powershell
npm.cmd run seed:all
```

Development server and seed commands share `backend/config/environment.js`. In development they read the project `.env` MongoDB URI, default to the local MongoDB service when absent, and explicitly select `winestore_db`. The previous `wine_store` URI was inherited by the process and was absent from the Windows user and machine environment settings. Development commands now work with that inherited setting present. In production, process environment variables take precedence over `.env` and the connection uses the database in the resolved URI. Test connections use `winestore_test_db`.

Individual seed commands are available. Run categories and brands before products.

```powershell
npm.cmd run seed:admin
npm.cmd run seed:categories
npm.cmd run seed:brands
npm.cmd run seed:products
npm.cmd run seed:banners
npm.cmd run seed:regulations
```

| Collection | Records on an empty database after `seed:all` |
| --- | ---: |
| `users` | 1 administrator |
| `categories` | 5 |
| `subcategories` | 28 |
| `brands` | 62 |
| `products` | 198 |
| `inventories` | 198 |
| `banners` | 3 |
| `stateregulations` | 6 |
| Other collections | 0 |

The [bundled demo](../backend/data/demo-catalog.csv) contains 45 wines, 30 beers, 96 spirits, 11 liqueurs and related drinks, and 16 non-alcoholic drinks. The importer sets the immutable `catalogSource` to `demo` for this file. Fictional rows can use `imageStatus: "omitted"` only with an empty image array. User-supplied products and ordinary administrator creations require a verified primary photo to publish. The upgraded development database also keeps 100 archived fixtures and their 100 inventory records. The regulation fixtures contain no minimum-age claims and are seeded with `verified` and `allowed` set to false.

Seeders insert missing records and report insert counts by collection. Reruns preserve existing administrator credentials, customers, product edits, stock quantities and regulation changes. If a product is present without an inventory, rerunning the product seeder creates the missing inventory. The seeders leave orders, payments and customer data to future workflows.

## Run verification

```powershell
npm.cmd run test:phase2
npm.cmd run test:phase3
npm.cmd run test:phase4
npm.cmd run test:phase5
npm.cmd run test:phase6
npm.cmd run test:phase7
npm.cmd test
```

The suites connect to `mongodb://127.0.0.1:27017/winestore_test_db` and use randomly suffixed collections. Test teardown removes only collections created by the current run. Phase 2 covers the Express health endpoint, authentication and security. Phase 3 covers model constraints, indexes, references, simulation snapshots, sample data, repeated seeding and preservation of existing records. Phase 4 covers public catalog reads, administrator mutations, taxonomy relationships, audit entries and image uploads through the HTTP API. Phase 5 covers inventory, pricing, CSV validation, restart recovery, concurrency, notifications and the dashboard.

## Inventory and pricing recovery on standalone MongoDB

`managementoperations` stores the administrator-scoped key, normalized request hash, and durable result. The indexed key distinguishes a replay from a conflicting request. Apply stock, threshold, and price changes through the management routes so the history is recorded. The mutation compares the current version and atomically sets the new value and the pending event in `inventories` or `products`. Each write requests journaled majority acknowledgment. [MongoDB single-document atomic writes](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)

The pending event holds the operation ID, product and SKU, actor, timestamp, reason, and before and after values. Materialization writes fixed-ID events to `inventorylogs` and `auditlogs`, then records the operation result and clears the pending marker. Each step can be repeated after a failure. Subsequent changes to the same target can finish its pending event before proceeding. An interrupted request can leave a current quantity or price visible while the immutable history is being materialized. A completed response means the value and history are durable. Existing stock records and historical order snapshots require no migration.

Accepted batches persist a validated manifest before applying rows. Each row has a derived operation key. A worker can finish the remaining rows and the batch audit after a restart. Batch execution can produce mixed outcomes because the inventory for each row is checked again against its current version. An operation claimed just before a server interruption and without a staged event or accepted batch can be resumed by submitting the same request and key. Keep operation records for as long as clients may replay those keys.

The server starts maintenance after MongoDB connects and waits for the active pass during shutdown. Set `STOCK_ALERT_INTERVAL_MS` in the environment for the time between passes. The default is 60,000 ms. Scheduled passes are disabled under `NODE_ENV=test`. Each pass recovers staged events and batches, then reconciles one notification per administrator and product. The unique index prevents duplicates and newer inventory versions replace older alert observations. Crossing into low stock or reaching zero updates the alert, and restocking above the threshold resolves it. It uses in-app notifications.

## Atlas deployment path

Mongoose selects the database from the validated connection settings. The test environment selects the loopback test database regardless of inherited cloud variables. A topology check enables transactions on a replica set or sharded deployment. Production requires this support. Each transactional callback receives the same session and uses snapshot reads, majority journaled commits and a bounded retry budget. [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/)

Stock and pricing transactions commit the target change, history events and replay result together. Batches keep their per-row idempotency contract. Transactions also pair simulated orders with associated payment writes at workflow checkpoints, serialize default address changes through the user record, and pair administrator account, banner, settings and moderation updates with their audit entries. Order reservation, cart and notification steps retain deterministic keys and recovery checkpoints across transactions. Published review aggregates come from the current published review records.

Subcategory reparenting and writes that assign a product share a transaction fence hosted in the database. Standalone development uses a renewable lease for those competing writes. Scheduled stock alerts, recovery and image reconciliation also take the database-backed lease and release it after the pass. Expiry enables another process to resume after a failure. Unique operation and notification indexes, stock version checks and immutable historical snapshots continue to safeguard replays.

| Runtime collection | Record and index |
| --- | --- |
| `runtimeleases` | One record per lease or transaction fence. Leases hold an owner and expiry, with a TTL index on expiry. Transaction fences keep a revision and have no expiry. |
| `runtimequotas` | One request counter per scope, client and time window, with a TTL index on expiry. |
| `imagecleanups` | One pending cleanup record per managed asset ID. An index orders work by its next retry time. |

### Catalog transfer

The migration tools use the existing schemas and index definitions. The upgraded development database has 6 categories, 32 subcategories, 84 brands, 298 products and 298 inventories including inactive and archived records, plus 3 banners, 0 store settings records and 6 draft regional rules. The settings API supplies defaults when the collection has no settings record. The storefront and current stock reports exclude archived products. The inventory history and direct administrator lookups retain their identifiers.

The allowlisted transfer retains IDs, relationships, integer paise and available quantities. It rejects unresolved stock changes and outstanding reservations. Draft regulations and the settings checkout flag are normalized for the destination. The tool compares a configured destination before copying, takes a checksummed source and target backup, inserts missing records by ID, and verifies resulting counts, references and index definitions. Existing matching records pass replay checks. The transfer excludes users, orders, payments, logs, sessions, and authentication challenges. A separate seeder creates the production administrator. [Migration and recovery commands](deployment-guide.md#preview-backup-and-migration)

## Phase 6 customer and demonstration workflow

Each cart and wishlist uses a unique customer key. Optimistic document versions prevent lost edits. Cart totals come from current catalog prices, and wishlist and recently viewed reads use current visibility and availability. Address writes are owner scoped. The partial unique index on default addresses enforces at most one default per customer. On standalone MongoDB, an interrupted switch can leave no default until the customer retries. On a replica set, demotion and promotion commit together. Account deactivation revokes all sessions in the same user write and keeps historical customer references intact.

A checkout accepts a synthetic local demonstration plan only after owner, catalog, age and regional validation. The plan persists frozen cart lines, catalog price snapshots, a server-generated synthetic address and the selected outcome in `managementoperations`. A cart marker binds the plan to the version reviewed during checkout. Successful and pending checkout outcomes conditionally clear only that cart version. Edits made while the plan is running are preserved. Failed payments preserve the cart and do not reserve units.

Each reservation and release reuses the journaled inventory compare-and-set path with a deterministic child key. Inventory logs attribute the simulated movement to the customer and order, and record available and reserved balances. If one reservation fails for insufficient stock, the operation compensates its already-reserved lines before recording rejection. A staged order is hidden until stock, the payment record and its notification are durable. Cancellation uses a durable order marker plus unique stock-release and payment event IDs. The maintenance job resumes accepted checkouts and cancellations after interruption. During recovery, a cancellation can release inventory before the final order status becomes visible. A retry with the original key reuses the prior order and completed steps.

Unit-priced order snapshots and payment events are immutable through the customer API. Every payment and refund is simulated. A pending payment is an outcome the demo can inspect or void. Catalog review aggregates are calculated from the same published review records as the public review API. This avoids asynchronous rating counters during concurrent edits and preserves the legacy product aggregate fallback for products with no review records.

## Phase 7 administrator operations and recovery

Administrator order status updates, cancellation, voids, and refunds use the existing `managementoperations` journal. The order document records which operation holds its workflow marker. Status changes, reservation consumption, and refund writes are fenced using the current document version and deterministic operation IDs. A simulated completion consumes reserved units. Cancellation releases them and refunds the amount still refundable. Payment events are append-only through the management API. The read model can temporarily show intermediate order or payment state during recovery. The same key retrieves the existing operation result, and maintenance completes a staged operation after a restart.

Customer account blocking updates the status, revokes sessions, and stages the administrative event in one conditional write to the user document. Recovery writes the fixed-ID audit row, records the replay result, and clears the marker. Unblocking follows the same journal and leaves the customer signed out. Ordinary content, settings, moderation, and support writes use version checks where document updates could overlap. These writes append their audits after the resource write. An interruption between the two writes can require administrative reconciliation. Banner reorder validates its input first and saves the affected banners individually.

Analytics use UTC creation dates and immutable payment event timestamps. Financial totals are summed in integer paise and encoded as decimal strings. Charts combine current collection snapshots with dated events. Inventory trends show observed transitions, and older movement logs without a threshold snapshot contribute only to transitions that can be established from recorded quantities. The recently viewed ranking counts customers whose bounded history contains the product. A read-only report makes no analytics records by itself.

For hosted environments, database-backed rate counters and image cleanup records supplement the maintenance lease. Cloudinary image references live in the existing catalog fields. The cleanup worker checks current catalog, branding, and profile references before deleting an app-managed object. The image transfer tool uses a backup and updates a destination field only while its previous value still matches. [Image storage and transfer setup](deployment-guide.md#set-up-cloudinary)
