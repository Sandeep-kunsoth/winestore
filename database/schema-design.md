# Winestore database schema

The backend uses MongoDB and CommonJS Mongoose models. Most collections have `createdAt` and `updatedAt`. `inventorylogs` and `auditlogs` use `createdAt` as the event timestamp. Fields ending in `Paise` use non-negative safe integers and represent INR at 100 paise per rupee. Order and refund calculations use integer arithmetic, including when an intermediate result exceeds JavaScript's safe-integer range.

## Catalog and stock

| Collection | Fields and relationships | Constraints |
| --- | --- | --- |
| `categories` | `name`, `slug`, `description`, `isActive` | Unique normalized slug |
| `subcategories` | `category` → Category, `name`, `slug`, `isActive` | Unique slug within a category. The catalog API permits parent reassignment only when the subcategory has no products. |
| `brands` | `name`, `slug`, `description`, `logo`, `countryOfOrigin`, `isActive` | Unique normalized slug serves as the brand identifier. The logo is optional and accepts an HTTPS URL. |
| `products` | `name`, `sku`, `slug`, `brand` → Brand, `category` → Category, `subcategory` → Subcategory, `countryOfOrigin`, `stateOfOrigin`, `originCollection`, `originSource`, `volumeMl`, `alcoholPercentage`, `alcoholSource`, `classification`, `description`, `images`, `imageStatus`, `imageHashes`, `catalogSource`, `pricePaise`, `averageRating`, `reviewCount`, `isFeatured`, `isActive`, `isPublished`, `archivedAt` | Unique SKU and slug. Subcategory must belong to its category. Country code IN selects the Indian collection. Published products require a country and verified photos, with a photo-free option for the bundled demo. Only those fictional rows may use `omitted` with an empty image list. The maximum is five images. Archival retains IDs and inventory. |
| `inventories` | `product` → Product, `availableStock`, `reservedStock`, `lowStockThreshold`, `lastRestockedAt`, `pendingChange` | One inventory record per product. Quantities are non-negative safe integers. Management writes conditionally update the version and store the pending change atomically. |
| `inventorylogs` | `product` → Product, `sku`, actor `administrator` or `customer` → User, `adjustmentType`, `adjustmentQuantity`, `previousStock`, `updatedStock`, `lowStockThreshold`, `reason`, `operationId`, `batchOperationId`, `createdAt`; demo events include `order`, `previousReservedStock` and `updatedReservedStock` | Append-only. The adjustment equals the change in available stock. Demo completion consumes only reserved stock and can record a zero change in available stock. New events have a unique operation ID. |
| `managementoperations` | actor `administrator` or `customer` → User, `key`, `requestHash`, `state`, `result`, `failureStatus`, `failureMessage`, optional `batchAction` and `batchRows` or `orderAction` and `orderPlan` | Unique key per actor. Customer keys include the customer ID. Accepted batches and demo orders persist their plans for recovery. |

Inventory is the source of stock quantities. Its stock state is computed from available stock and the threshold. Inventory and Product both use an internal `pendingChange` field. It holds one committed event until its log and replay result are durable. Product stages price changes in this field. Public ratings are calculated from published, non-withdrawn reviews. The stored product rating is a legacy fallback for products without review records.

The catalog API saves a new product as a draft, initializes its inventory, and then publishes when requested. Public queries also check for an inventory document and active taxonomy references. The server serializes product writes and parent changes for the same subcategory within its process. Deployments that run multiple catalog writers would need shared coordination for reparenting.

## Accounts and customer activity

| Collection | Fields and relationships | Constraints |
| --- | --- | --- |
| `users` | `fullName`, `email`, `mobileNumber`, `passwordHash`, `dateOfBirth`, `state`, `role`, `profileImage`, `status`, `emailVerified`, `emailVerification`, `passwordReset`, `refreshSessions`, `lastLogin`, `termsAcceptedAt`, `deactivatedAt`, private `recentlyViewed[]` → Product, `accessVersion`, `pendingAccessChange` | Unique email and a partial unique index for one administrator. Viewing history is capped at 20 distinct products. Blocking and deactivation revoke active sessions. The access marker preserves the pending block or unblock audit. |
| `carts` | `customer` → customer User, `items[]` with `product` → Product and `quantity`, internal `checkoutOperation` | One per customer, one line per product and positive whole-unit quantities. Optimistic versions protect edits and clearing during checkout. |
| `wishlists` | `customer` → customer User, `products[]` → Product | One per customer and one entry per product within the wishlist. |
| `addresses` | `user` → customer User, `label`, `recipientName`, `phoneNumber`, `line1`, `line2`, `landmark`, `city`, `state`, `postalCode`, `country`, `addressType`, `isDefault` | At most one default per customer. Customer API addresses use Indian mobile and PIN formats. |
| `reviews` | `user` → customer User, `product` → Product, `rating`, `title`, `comment`, `moderationStatus`, `moderationHistory[]`, `verifiedDemoOrder`, `withdrawnAt` | One review per user and product. Integer rating from 1 through 5. Moderation history captures the administrator, prior and updated status, reason, and timestamp. |
| `notifications` | `user` → User, `type`, `title`, `message`, `readAt`, `dismissedAt`, internal `eventKey`, optional `stockAlertProduct` → Product, `stockStatus`, `stockVersion` and `resolvedAt` | `readAt` is null for unread notifications. Customer event keys deduplicate durable order and support notices. One stock alert per administrator and product. |
| `supporttickets` | `customer` → customer User, `assignedTo` → optional admin User, `subject`, `message`, `category`, `ticketNumber`, `status`, `replies[]` with `author` → User, `message` and `createdAt` | Unique ticket numbers. Status is `open`, `in_progress`, `resolved` or `closed`. Customer mutations preserve the conversation. |

## Simulated orders and store configuration

| Collection | Fields and relationships | Constraints |
| --- | --- | --- |
| `orders` | `orderId`, `customer` → customer User, `items[]` with `product` → Product plus `name`, `sku`, `volumeMl`, `quantity`, `unitPricePaise`, synthetic `deliveryAddress` snapshot, `currency`, `subtotalPaise`, `discountPaise`, `deliveryChargePaise`, `totalPaise`, `status`, `paymentStatus`, `mode`, `statusHistory[]`, `cancellation`, internal `workflow`, `cancellationOperation` and `adminOperation` | Unique order ID. Items, address and pricing are immutable after creation. The workflow markers coordinate publication, completion, cancellation and payment changes. Each status event keeps the actor and timestamp. |
| `payments` | `paymentId`, `order` → Order, `amountPaise`, `currency`, `mode`, `status`, `refunds[]`, `events[]` with `type`, `operationId`, `amountPaise`, `reason` and `occurredAt` | One simulated payment per order. Payment equals the order total. Events are immutable. Cumulative refunds are bounded by the payment amount. |
| `banners` | `slug`, `title`, `body`, `subtitle`, `imagePath`, `imageAlt`, `linkPath`, `displayPosition`, `displayOrder`, `isActive`, `startsAt`, `endsAt`, `archivedAt` | Unique slug, safe internal link, ordered visibility dates, and optimistic concurrency. Public reads exclude archived, inactive, and out-of-window banners. |
| `stateregulations` | `state`, `allowed`, `verified`, `minimumAge`, `source`, `effectiveFrom`, `effectiveUntil`, `verifiedAt`, `verifiedBy` → optional admin User, `notes` | Unique normalized state. Eligibility requires verification, an effective window, and a valid allowed rule. Draft changes to substantive rule fields clear verification. |
| `auditlogs` | `administrator` → admin User, `action`, `targetType`, `targetId`, `outcome`, `details`, `createdAt`, optional `operationId`, `batchOperationId`, `reason`, `before`, `after` | Append-only. Phase 5 writes immutable before and after values. An operation ID is unique when present. Generic target IDs identify historical resources without requiring them to resolve. Keep sensitive values out of audit details. |
| `settings` | `key`, `storeName`, `storeDescription`, `supportEmail`, `contactInformation`, `storeLogo`, `publicAnnouncement`, `maintenanceMode`, `homepage`, `lowStock`, `notificationPreferences`, `currency`, `defaultDeliveryChargePaise`, `featureFlags`, `updatedBy` → optional admin User | Singleton keyed by `store`. Public reads use an explicit projection. Checkout activation comes from the existing environment guard. |

The demo workflow records a pending, confirmed, or cancelled order. Administrator progression can add `processing`, `shipped`, and `delivered` labels to the simulation. Demo payments are pending, paid, failed, voided, partially refunded, or refunded and always use `mode: simulated`. A change to a saved address or catalog price leaves existing snapshots intact.

## Indexes

| Collection | Database indexes beyond `_id` |
| --- | --- |
| `users` | Unique `email`; partial unique `role` for admins; sparse `emailVerification.hash`, `passwordReset.hash`, and `pendingAccessChange.operationId` |
| `categories`, `brands` | Unique `slug` |
| `subcategories` | Unique `(category, slug)` |
| `products` | Unique `sku` and `slug`; `(isActive, category, pricePaise)`, `(isActive, subcategory, pricePaise)`, `(isActive, originCollection, pricePaise)`, `(isActive, countryOfOrigin, stateOfOrigin)`, `(isActive, brand, pricePaise)`, `(isActive, pricePaise)`, `(isActive, isFeatured, createdAt desc)`; weighted text index on `name` and `description`; sparse `pendingChange.operationId` |
| `inventories` | Unique `product`; sparse `pendingChange.operationId` |
| `inventorylogs` | `(product, createdAt desc)` and `(administrator, createdAt desc)`; sparse unique `operationId` |
| `managementoperations` | Unique `(administrator, key)` with customer keys scoped in `key`; partial `(state, batchAction)` and `(state, orderAction)` for recovery |
| `carts`, `wishlists` | Unique `customer` |
| `addresses` | `(user, updatedAt desc)` and partial unique `(user, isDefault)` for default addresses |
| `reviews` | Unique `(user, product)`, `(product, createdAt desc)`, and `(product, moderationStatus, createdAt desc)` |
| `notifications` | `(user, readAt, createdAt desc)`; partial unique `(user, stockAlertProduct)` for stock alerts and `(user, eventKey)` for customer events |
| `orders` | Unique `orderId`; `(customer, createdAt desc)`, `(status, createdAt desc)` and `workflow` |
| `payments` | Unique `paymentId` and `order`; `(status, createdAt desc)` |
| `banners` | Unique `slug`; `(isActive, displayOrder)` |
| `supporttickets` | `(customer, updatedAt desc)`, `(status, updatedAt desc)`, and sparse unique `ticketNumber` |
| `stateregulations` | Unique `state` |
| `auditlogs` | `(administrator, createdAt desc)`, `(targetType, targetId, createdAt desc)`, `(action, targetId, createdAt desc)`; sparse unique `operationId` |
| `settings` | Unique `key` |

The schema files define index options. `database/indexes.js` provisions collections and indexes without dropping existing indexes. MongoDB enforces uniqueness. Validated Mongoose writes enforce references and cross-field checks. The inventory and pricing services use conditional MongoDB writes with validated values for their atomic state and event updates. Keep historical references intact by archiving catalog records with `isActive`.
