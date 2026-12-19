# Catalog replacement — current status (13 Dec 2026)

This document previously described a fictional 198-product demo catalog seeded by the
previous agent. That description is superseded by the completed continuation below.
Full record: `documentation/project-summary.md` and `documentation/continuation-status.md`.

## What happened

1. The previous agent seeded 198 invented demo products (`catalogSource:'demo'`,
   `imageStatus:'omitted'`, no images) and archived the 100 legacy fictional products.
2. The supplied branded dataset was present at root `catalog-products.txt`
   (JSON array, 198 rows) but had never been imported.
3. In this continuation:
   - Verified backup written to `database/backups/catalog-2026-12-13T12-04-43-945Z-….ejson`.
   - `npm run catalog:replace` imported all 198 supplied products (names, volumes,
     descriptions and demonstration prices preserved; prices stored as integer paise),
     created one inventory per product, published all 198, and archived all 198 fictional
     demo products (inactive, unpublished, `archivedAt` set; records retained).
   - Indian Collection 99 / International Collection 99; 118 supplied brands active;
     84 superseded brands inactive. Category hierarchy (5 active main categories,
     28 active subcategories) preserved from the existing MongoDB records.
   - Semantic-search index rebuilt on the 198 supplied products.
   - Second replace run inserted 0 records, proving idempotent seeding. Future seeding
     reads only the supplied dataset (`catalog-products.txt`); the fictional demo catalog
     is never restored.

## Images

Per owner instruction, image collection was stopped and product photos are optional.
Verified images: 0/198; all products render the existing placeholder
(`/uploads/products/placeholder.svg`) until the administrator uploads verified photos
through the admin product editor. 31 unverified candidate files downloaded earlier
remain preserved in `backend/image-inbox/` and are not associated with any product.
Missing-image report: `documentation/product-image-progress.json`
(missing 198, coverage 0%).
