# Winestore

Winestore is a MEAN-stack academic demonstration. Browse 198 fictional beverages across five categories, manage a customer account, and administer the catalog and inventory. Prices are illustrative INR amounts. Orders, payments, refunds, tracking and invoices describe simulated activity. Hosted checkout is disabled.

**Live website:** pending verified deployment  
**Source repository:** pending publication

| Storefront | Administration |
| --- | --- |
| ![Winestore catalog](documentation/screenshots/demo-catalog.png) | ![Winestore administrator workspace](documentation/screenshots/admin-dashboard.png) |

Winestore uses Angular 21, Node.js, Express, MongoDB and a separate Python FastAPI service. Customers can browse and manage wishlists, carts, and simulated order history. Administrators can manage products, stock, pricing and reviews. Role checks, refresh-token rotation, audit history, MongoDB transactions and recovery protect sensitive operations.

## Start locally

Install compatible Node.js and start local MongoDB. Node.js 24.11.1 and npm 11.6.0 were used for Phase 9. Configure the backend from its existing `.env.example` and keep your local credentials private.

In a PowerShell window from the repository root:

```powershell
Set-Location backend
npm.cmd ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd start
```

In a second PowerShell window from the repository root:

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd start
```

Open [Winestore](http://localhost:4200), [the administration dashboard](http://localhost:4200/admin/dashboard), or [API health](http://127.0.0.1:5000/api/health). Customers and the seeded administrator sign in through the same page.

On a fresh local database, configure the administrator variables and run `npm.cmd run seed:all` in `backend`. The [bundled product list](backend/data/demo-catalog.csv) includes 62 fictional brands and 28 subcategories. Product cards use text labels where photos are omitted. For an existing installation, see the [catalog replacement report and commands](documentation/catalog-replacement.md).

## Verify

Run `npm.cmd test` in `backend`. In `frontend`, use `npm.cmd run typecheck`, `npm.cmd run build:staging`, `npm.cmd run build`, `npm.cmd test`, and after the production build, `npm.cmd run test:e2e`. See the installation guide for browser and replica-set tests. Tests use per-run collections in `winestore_test_db`.

## Cloud preparation

Phase 9 adds production configuration validation, catalog and image migration tools, MongoDB replica-set transactions, Cloudinary storage, and a same-origin Vercel proxy for the Render API. From `backend`, run the read-only default previews with `npm.cmd run db:migrate -- --preview` and `npm.cmd run images:migrate -- --preview`. Atlas, Cloudinary, SMTP and hosted routing require separately configured services and staging verification.

## Optional AI features

Phase 10 adds semantic catalog search, retrieval-based website help, and experimental administrator forecasts and review sentiment. Express owns authentication and catalog data. The private Python 3.12 service runs on `127.0.0.1:8000` and uses local models. Set `AI_ENABLED=true` after configuring both services with the same private token. The default setup keeps AI disabled. [Local AI setup](documentation/installation-guide.md#optional-python-ai-service)

The forecasting and sentiment models use synthetic academic datasets. Production checkout remains disabled. [AI architecture and retraining](documentation/ai-ml-documentation.md) · [Measured model comparison](documentation/model-evaluation.md) · [Dataset sources](documentation/dataset-documentation.md)

## Release and portfolio

The release documentation includes the project summary, architecture diagram, screenshots and a resume description. The deployment checklist records local work and the staged actions for Atlas, Cloudinary, SMTP, GitHub, Render, FastAPI and Vercel. [Portfolio overview](documentation/project-overview.md) · [Requirements](documentation/requirements.md) · [Deployment checklist](documentation/release-checklist.md)

- [Installation and local configuration](documentation/installation-guide.md)
- [Atlas, Cloudinary, Render, Vercel and GitHub setup](documentation/deployment-guide.md)
- [Routes and frontend API integration](documentation/frontend-integration.md)
- [REST API](documentation/api-documentation.md)
- [Architecture](documentation/system-architecture.md)
- [Testing report](documentation/testing-report.md)
