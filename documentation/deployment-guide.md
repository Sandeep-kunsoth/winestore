# Production preparation

Winestore is an academic demonstration. The release is verified locally and is prepared for Atlas, Cloudinary, Render, Vercel and a separate FastAPI service. Hosted verification begins after the service credentials, an authorized repository and isolated staging destinations are available.

## Set up MongoDB Atlas

1. Create an account in the Atlas console. Choose or create an organization and project. Use a separate staging project or cluster and create a production cluster in the region selected for the future backend. Choose a tier that fits the connection and backup requirements. [Atlas cluster setup](https://www.mongodb.com/docs/atlas/create-connect-deployments/)
2. In the project’s **Database & Network Access**, open **Database Users** and choose **Add New Database User**. Choose password authentication and generate a random password. Grant the built-in role `readWrite` for the specific database `winestore_db`. In Atlas UI, use database-scoped privileges in place of the default broad role. Restrict this user to the intended cluster. Provision separate credentials for staging and for a temporary migration client. The app role needs reads, writes, collection creation and index creation in its database. [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/)
3. In **IP Access List**, add the migration workstation’s public IP as a temporary entry. For the future Render service use the service’s outbound ranges or assigned dedicated outbound IPs. Remove the temporary workstation entry once provisioning and migration are done. [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/add-ip-address-to-list/) · [Render outbound addresses](https://render.com/docs/outbound-ip-addresses)
4. Open the cluster and choose **Connect**, then **Drivers** and **Node.js**. Copy the SRV connection string. Fill in the username, percent-encoded password and the application database in the path. Keep TLS validation enabled. For example, use the shape `mongodb+srv://USERNAME:ENCODED_PASSWORD@CLUSTER.mongodb.net/winestore_db`. [Atlas connection instructions](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/) · [MongoDB URI encoding](https://www.mongodb.com/docs/manual/reference/connection-string/)
5. Store the resulting URI as `MONGODB_URI` in the backend environment. `MONGODB_DB_NAME` can specify the database explicitly. Production requires a remote authenticated TLS deployment that supports transactions. The backend uses a pool of up to 20 connections, a 10-second server selection timeout and a 5-second wait queue timeout. Account sessions and customer records belong in the database dedicated to that environment. Use the authorized read-only migration preview to verify connectivity. Express provisions indexes on startup and `/api/health` becomes ready once the database and indexes are available.

## Preview, backup and migration

Run the following from `backend`. The default preview reads the local development catalog. It prints counts without modifying MongoDB or contacting a remote service.

```powershell
npm.cmd run db:migrate -- --preview
npm.cmd run images:migrate -- --preview
```

1. Before an actual migration, place the store in a maintenance window and stop catalog mutations on source and destination. Resolve outstanding stock or order reservations through the existing workflow. The snapshot check rejects pending stock changes and outstanding reservations because their associated orders and history are outside the catalog transfer.
2. Set `MIGRATION_TARGET_URI` to the vetted destination URI and `MIGRATION_TARGET_DATABASE=winestore_db` for the migration process. Keep those credentials in a private environment or secret manager. Leave `MIGRATION_SOURCE_URI` empty for local defaults. If your local MongoDB requires credentials, supply its loopback URI. The source database name is fixed to `winestore_db`. Use an encrypted, access-restricted directory for `CATALOG_BACKUP_DIR`.
3. Run `npm.cmd run db:migrate -- --preview` again. A configured preview connects to the destination for a read-only comparison. Check database scope, counts, identifiers, index definitions and conflicts before proceeding.
4. When the destination has been approved, run the apply command. It writes a checksummed Extended JSON snapshot containing the source catalog and pre-import destination catalog before copying. Allowlist entries include categories, subcategories, brands, products, inventory, banners, settings and draft regional rules. The importer checks retained IDs, exact paise and quantities, references, counts, and secondary indexes. Replays of identical records are safe. Conflicting destination records require investigation before applying. The source connection is read-only by behavior, and migration leaves the source data in place.

```powershell
npm.cmd run db:migrate -- --apply
```

5. Complete the media transfer before starting the first cloud application instance. Bootstrap the production administrator separately using `NODE_ENV=production`, a production `MONGODB_URI`, `ADMIN_EMAIL`, and a random strong `ADMIN_PASSWORD` of at least 16 characters. Run `npm.cmd run seed:admin` from `backend`. The command creates the unique administrator if absent. Remove bootstrap variables from the runtime environment afterward. The catalog importer excludes users, address books, order and payment histories, reviews, audit logs, authentication tokens, and sessions. Regional rules are imported as unverified drafts.

### Recovery

Keep the original source and backup path until the destination is accepted. Re-run an interrupted import with the same catalog input and target after an ordinary preview. The tool inserts missing IDs and verifies existing content before it proceeds.

For a clean recovery of the backed-up source catalog into another approved destination, first point the migration environment at the new cluster and use the same database name. Run the preview below, then use `--apply` in place of `--preview` when the results match. The digest is checked before reuse.

```powershell
npm.cmd run db:migrate -- --preview --from-backup 'C:\PrivateBackups\catalog-APPROVED.ejson'
```

The application snapshot covers catalog records and index specifications. For recovery of an already active destination, take an Atlas snapshot or use MongoDB Database Tools to back up the full database to restricted storage. Restore to a separate cluster first, verify account and catalog integrity, then switch the service’s URI under a separate change. Preserve Cloudinary objects referenced by the recovered version. [Atlas backup and restore options](https://www.mongodb.com/docs/atlas/backup-restore-cluster/)

## Set up Cloudinary

1. Create the staging or production Cloudinary product environment. Open the console API credentials and copy its cloud name, API key and API secret into the backend secret environment.
2. Set `IMAGE_STORAGE=cloudinary` with `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`. Each deployment should have its own cloud environment. The server signs image requests and stores the public HTTPS delivery URL.
3. After the catalog transfer, give the migration process those credentials and the approved Atlas destination variables. Run the preview, then apply after approval. This uses the local product and banner directories to read validated image inputs. Bundled placeholders continue to use `/uploads`. The tool deduplicates assets by content, backs up catalog references, compares record versions before replacing references, and leaves original files intact.

```powershell
npm.cmd run images:migrate -- --preview
npm.cmd run images:migrate -- --apply
```

Product and banner uploads use the existing JPEG, PNG and WebP restrictions and server-side raster decoding. Profile photos, brand logos, and the store logo accept validated HTTPS delivery URLs, including Cloudinary URLs from a separate media folder. Their media is managed in the Cloudinary console. The app controls deletion only within its own product and banner namespaces. An hour-delayed cleanup record covers an upload interrupted before its catalog reference is committed. Replacement marks unused objects for the maintenance worker. [Cloudinary SDK configuration and uploads](https://cloudinary.com/documentation/node_integration)

4. In the authorized staging environment, upload a small raster image to a disposable fictional draft. Open its HTTPS URL and confirm the Cloudinary asset belongs to the staging cloud and the app namespace. Replace the image, then remove the replacement with the existing editor. Check the product and banner previews and verify that referenced assets remain reachable. Check that the maintenance pass removes the unreferenced asset in Cloudinary. Allow the scheduled maintenance interval and the recovery delay appropriate to the failed-upload case. [Cloudinary managed asset deletion](https://cloudinary.com/documentation/delete_assets)

## Backend environment

| Setting | Production value or purpose |
| --- | --- |
| `NODE_ENV`, `HOST`, `PORT` | Use `production` and `0.0.0.0`. Let Render supply `PORT`. |
| `MONGODB_URI`, `MONGODB_DB_NAME` | Secret Atlas URI and optional exact database name. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Independent random values. Generate each with a reputable secret generator using at least 32 random bytes. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Separate bootstrap credentials for `seed:admin`. Remove after provisioning. |
| `FRONTEND_URL`, `ALLOWED_ORIGINS` | Canonical HTTPS site origin and exact comma-separated additional trusted origins if required. |
| `TRUST_PROXY_HOPS` | Exact number of trusted hops from Express. Start with the immediately verified ingress hop and verify forwarded client identity in staging before increasing it. |
| `REFRESH_COOKIE_SECURE` | Optional for local HTTPS. Production always uses a Secure, host-only HttpOnly cookie with SameSite=Lax and an `/api/auth` path. |
| `IMAGE_STORAGE`, `CLOUDINARY_*` | Use `cloudinary` and the environment’s server credentials. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | SMTP endpoint and transport. Use port 465 with `true` for implicit TLS or 587 with `false` for required STARTTLS. |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Authenticated SMTP credentials and provider-verified sender. |
| `STOCK_MAINTENANCE_ENABLED`, `STOCK_ALERT_INTERVAL_MS` | Keep at least one instance enabled and use the default 60-second interval unless tuning is needed. A MongoDB lease selects the current worker. |
| `DEMO_CHECKOUT_ENABLED` | Set `false` in every hosted environment. |
| `AI_ENABLED`, `AI_SERVICE_URL`, `AI_SERVICE_TOKEN`, `AI_TIMEOUT_MS` | Start with AI disabled. After the Python service is ready, supply its approved HTTPS origin and the same high-entropy private token in both deployments. The default gateway timeout is 3,500 ms. |

Verification and recovery messages use the configured SMTP provider. Password and email changes also send security notices to the appropriate account address. SMTP failure details are logged generically. In development and tests, the optional local mail outbox is under `backend/logs/dev-mail`. If using SMTP on Render, choose a service plan that permits the relevant outbound port. Render’s free services block 465 and 587. [Render SMTP limitations](https://render.com/articles/can-i-send-email-over-smtp-from-render)

After authorizing staging, verify the provider sender identity matching `SMTP_FROM`. Register a staging mailbox and confirm the verification message arrives. Then request a reset, consume its code once, and sign in with the new password. Confirm an account security notice reaches the staging address and prior session access is revoked. Handle codes in the staging inbox and keep SMTP credentials in the provider and Render secret stores.

## Render backend settings

| Render setting | Value |
| --- | --- |
| Service type and runtime | Web Service, Node |
| Root directory | Repository root |
| Install/build command | `npm ci --omit=dev --prefix backend` |
| Start command | `npm --prefix backend start` |
| Node version | `NODE_VERSION=24.24.0` for the patched Node 24 release used by the workflow configuration |
| Health check path | `/api/health` |
| Storage | Cloudinary for uploads |
| Deploy trigger | Manual until a later deployment is authorized |

The repository root keeps Express and the sibling database tools available. Express binds to the configured host and assigned port, and readiness waits for MongoDB and index provisioning. SIGTERM stops new HTTP traffic, waits for the active maintenance pass and disconnects the database. Stock and order journals are recoverable after shutdown. The health response reports only server and database readiness. [Render web services](https://render.com/docs/web-services) · [Health checks](https://render.com/docs/health-checks) · [Render Node versions](https://render.com/docs/node-version) · [Graceful shutdown](https://render.com/docs/deploys)

Free web services have idle spin-down and outbound SMTP restrictions and cannot receive private traffic. Standard SMTP on ports 465 or 587 needs a suitable backend plan. Choose staging resources based on the measured workload and authorize charges before provisioning. Local verification used Node 24.11.1. Confirm the updated hosting runtime in the first CI and staging runs. [Render free-plan limits](https://render.com/docs/free) · [Node.js 24.24.0 release](https://nodejs.org/en/blog/release/v24.24.0)

## Vercel frontend settings and authentication

1. Use the `frontend` root directory, the Angular framework preset, `npm ci`, build command `npm run build:vercel`, and output directory `dist/winestore/browser`.
2. For each deployment target, set the approved backend’s public HTTPS origin in the checked-in Vercel configuration. From `frontend`, run `npm.cmd run configure:vercel -- https://YOUR-SERVICE.onrender.com` with your real backend origin. This updates the two rewrites. For an independent staging configuration use the staging backend origin and a staging-specific build or branch. `npm.cmd run build:staging` produces the Angular staging bundle with the same relative API contract.
3. Configure the corresponding frontend HTTPS origin on that backend. The browser sends `/api/*` to the frontend domain, and Vercel forwards it to the paired backend. The same-origin URLs keep the refresh cookie scoped to the first-party frontend host. Vercel also forwards `/uploads/*` for bundled placeholders. Static Cloudinary image URLs load directly.
4. The SPA fallback serves `index.html` for Angular routes including direct visits and reloads. The configuration sets Content Security Policy, clickjacking protection, MIME sniffing protection and a restrictive referrer policy. Angular emits a normal stylesheet link so CSP can keep the script policy at `'self'`. API traffic uses `private, no-store`. Git-triggered Vercel deployment is disabled.
5. During hosted staging verification, inspect an actual login response for `Set-Cookie`, reload a protected route and check refresh, then confirm logout clears the cookie. Check that the browser points to `/api` on the staging domain, a forged or unrelated origin is rejected, SPA reloads work, and remote image previews and uploads meet the host’s proxy size limits.

The configuration generator accepts a public HTTPS origin and rejects the placeholder for a hosted build. A normal local Angular build works before hosts are assigned. [Vercel Angular support](https://vercel.com/docs/frameworks/frontend) · [External rewrites](https://vercel.com/docs/routing/rewrites) · [SPA route fallback](https://vercel.com/kb/guide/why-is-my-deployed-project-giving-404) · [Git deployment settings](https://vercel.com/docs/project-configuration/git-configuration)

## GitHub and CI

1. Initialize Git in the repository root if it is a fresh workspace. Run `git status --short --ignored` and use `git check-ignore backend/.env` to verify private files are excluded.
2. Review the candidate staged paths with `git diff --cached --name-only`. Review any existing history locally with a secret scanner that redacts findings. If a real secret was committed, rotate it and coordinate history cleanup before pushing.
3. Create a private empty repository on GitHub. After review and when ready to upload, stage the intended files, commit them, add the private repository remote and push the intended branch from your own Git session.
4. GitHub Actions runs backend regressions on loopback MongoDB and the transaction tests on a separate loopback replica set. The frontend job runs TypeScript, Angular unit tests, staging and production builds, and Playwright. Both workflows use disposable local service containers, read-only repository permissions and per-run fixture collection names. There is no production deployment job. [GitHub instructions for existing local code](https://docs.github.com/en/repositories/creating-and-managing-repositories/adding-locally-hosted-code-to-github)

The Python workflow installs pinned Python 3.12 dependencies and runs pytest against the local inference fixtures and model artifacts. The workflows need no production secrets. Check the first actual Actions run after the authorized push.

### Git publication commands

When ready to initialize the workspace, use PowerShell from the repository root:

```powershell
git init -b main
git check-ignore backend/.env frontend/.env.production ai-services/.env
git add -- .
git diff --cached --stat
node testing/check-release-index.cjs
git diff --cached --name-status
git commit -m "Prepare Winestore academic release"
```

Resolve any scanner findings before committing. Review the staged content and review any preexisting history separately. The scanner prints paths and match categories so credential values stay private. Create or choose the private destination only after publication authorization:

```powershell
gh auth login
$repo = 'OWNER/REPOSITORY'
gh repo create $repo --private
git remote add origin "https://github.com/$repo.git"
git push -u origin main
```

Use `git remote set-url origin "https://github.com/$repo.git"` if an existing origin must change. In GitHub, open **Actions** and verify all three workflows on the intended commit. [Connect existing local code to GitHub](https://docs.github.com/en/repositories/creating-and-managing-repositories/adding-locally-hosted-code-to-github)

## Before a hosted launch

- Configure Atlas, Cloudinary and SMTP on the intended isolated staging environment. Confirm service credentials using provider-specific verification.
- Review the separate catalog and image previews. Keep protected backups. Seed the production administrator separately.
- Recheck database, API and SPA readiness, first-party session rotation and logout, email verification and recovery, production checkout denial, and image limits through the hosted proxy.
- Review CI, dependency audits, least-privilege access, Render proxy trust, worker uptime and logging. Approve production deployment as a separate step.

## Future private AI service deployment

Provision a separate Python service using private HTTPS ingress or a token-authenticated HTTPS origin. With Render native Python, select `ai-services` as the root and configure the following:

| Setting | Value |
| --- | --- |
| Runtime | Set `PYTHON_VERSION=3.12.16` for the patched Python 3.12 release. Local Windows verification used Python 3.12.10. |
| Build | `python -m pip install -r requirements-runtime.txt` |
| Start | `uvicorn app:app --host 0.0.0.0 --port "$PORT" --workers 1 --no-access-log` |
| Health check | `/ready` for trusted local artifacts and token configuration; inspect `/health` for search and model availability |
| Secrets and peer origin | `AI_SERVICE_TOKEN` shared with the Express gateway, and exact HTTPS `AI_BACKEND_URL` matching Express |
| Capacity | Begin with one worker and the default `AI_MAX_IN_FLIGHT=4`. Measure memory, cold-start latency and concurrency in staging before choosing the final instance size. |

Use a private TLS listener with a trusted certificate if using Render Private Services and an internal hostname. An alternative is an HTTPS Web Service with the existing token requirement on all inference routes, restricted to backend ingress where the provider supports it. Its health and readiness endpoints disclose capability state only. Configure Express `AI_SERVICE_URL` to the selected HTTPS origin and activate `AI_ENABLED` after connectivity tests. Render free web services cannot receive private traffic. [Render Private Services](https://render.com/docs/private-services) · [Render Python versions](https://render.com/docs/python-version) · [Uvicorn settings](https://www.uvicorn.org/settings/)

Build from the authorized revision containing both Joblib/manifest pairs and `datasets/support_knowledge.json`. The production image can also be built with `docker build -f deployment/Dockerfile.ai ai-services`. It keeps benchmark weights, notebooks, training CSVs and development secrets out of the image. The selected TF-IDF search requires no transformer weights and rebuilds from Express. The old empty frontend/backend Docker, Nginx and Compose files are historical placeholders. The supported deployment targets here use the native backend and Vercel commands.

## Hosted staging verification

After authorizing the configured staging targets, use `Invoke-WebRequest -Uri 'https://YOUR-RENDER-HOST/api/health'` and `Invoke-WebRequest -Uri 'https://YOUR-AI-HOST/ready'` to check HTTP 200. Open the actual Vercel site, then read `/api/ai/status` from that origin and confirm the available models. Run the approved browser and data checks in [section E of the release checklist](release-checklist.md#e-hosted-verification). Record the actual URLs, responses, delivery checks, and browser results, then preserve validated backups and the compatible app revision for any rollback.

