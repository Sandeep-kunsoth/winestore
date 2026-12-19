# Winestore release checklist

## A. Completed in the workspace

- Express, Angular and FastAPI integration, local MongoDB workflows, and protected AI routes are implemented.
- The repository contains reproducible model and dataset inputs, model manifests, the supported Postman collection, and backend, Python and frontend CI workflows.
- Catalog and image preview tools are ready. Model evaluations and the local browser, security and build results are recorded. [Testing report](testing-report.md) · [API documentation](api-documentation.md)

## B. Account and destination setup

1. Create a private GitHub repository and designate a staging branch. Configure isolated Atlas, Cloudinary, and email resources separate from production.
2. Create an Atlas cluster and restricted database user for `winestore_db`. Add only the migration workstation and backend outbound IPs to the network access list. Copy the Drivers connection string from the chosen cluster.
3. Create a Cloudinary product environment and obtain its cloud name, API key and secret. Register and verify a sender with an SMTP provider.
4. Select a Render backend, a separate Python host, and a Vercel frontend project. Record their real origins in the private staging configuration. Reserve the first deployment for the approved staging rollout. [Provider settings](deployment-guide.md)

## C. Private credentials and configuration

- Inject the scoped Atlas URI, Cloudinary credentials, SMTP variables, both random JWT secrets, and the exact HTTPS Vercel origin into Render. Keep `DEMO_CHECKOUT_ENABLED=false`.
- Set `MIGRATION_TARGET_URI`, `MIGRATION_TARGET_DATABASE` and `CATALOG_BACKUP_DIR` for the deployment workstation. Examine the read-only catalog comparison and the media preview first.
- Set the same secret `AI_SERVICE_TOKEN` in both services and configure each service's approved HTTPS peer origin. Apply the Vercel rewrites after the Render hostname is assigned. [Variable names and commands](deployment-guide.md#backend-environment)

## D. Explicit authorization

- Review and stage the intended source, verify contents and file sizes, then commit and push only when the repository and target are approved. [PowerShell publication commands](deployment-guide.md#git-publication-commands)
- Approve the precise Atlas and Cloudinary destinations before applying either migration. Keep backups and provision the new administrator separately.
- Approve any plan charges and the separate staging and production deployment actions. Leave provider auto-deployment disabled until a future release policy is approved.

## E. Hosted verification

1. Check Vercel HTTPS, Render `/api/health`, Atlas connectivity and the **198 public demo products**. Verify the full product and inventory counts, relationships and exact prices against the authorized migration preview. The upgraded local database retains 100 additional archived products and their inventory.
2. Upload, replace and remove an eligible staging image on a disposable fictional draft. Inspect the delivery URL, the catalog reference, and orphan cleanup in Cloudinary.
3. Register a staging customer. Confirm verification delivery, login, first-party Secure refresh-cookie rotation during a protected page reload, recovery email and reset, a security notice, then logout and session revocation.
4. Sign in to the staging administrator account. Exercise product and inventory changes on a dedicated staging fixture, confirm audit history, and verify customer/admin boundaries and disabled checkout.
5. Check Python readiness and all four model capabilities, then switch AI off temporarily in staging and verify normal catalog search and navigation. Restore the intended flag after verification.
6. Reload deep public and protected routes, check the console and network panel, and confirm mobile images and layout. Record actual hosted URLs and observed results only after these checks. [Hosted rollout and rollback](deployment-guide.md#hosted-staging-verification)
