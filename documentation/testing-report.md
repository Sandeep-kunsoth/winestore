# Winestore testing report

## Phase 11 release verification

The release review covered Express routing, bearer and refresh sessions, customer and administrator ownership, Mongoose indexes and durable recovery, Angular API envelopes and route guards, Python service isolation, model bundles and dataset generation, Postman requests, dependency configurations, and hosting entry points. The source import check resolved 879 literal imports across 161 CommonJS files.

- The initial backend npm audit reported zero advisories. The Angular audit reported three advisories against its transitive CSS parser and four affected package entries. Pinning `css-what` 8.1.0 resolved them without a framework upgrade. The unused direct Angular animation dependency was removed. [CSS parsing advisories](https://github.com/advisories/GHSA-4x64-245j-54h4)
- Python's audit initially reported two unique advisories in two packages. Upgrading `python-dotenv` to 1.2.2 and pytest to 9.0.3 resolved them. The final npm audits and the `pip-audit` check of runtime, test and optional benchmark requirements reported zero known findings. [python-dotenv advisory](https://github.com/advisories/GHSA-mf9w-mj56-hr94) · [pytest advisory](https://github.com/advisories/GHSA-6w46-j5rx-g56g)
- Forecast and sentiment manifests loaded successfully. Retraining into a separate directory reproduced both model choices and reported test metrics. TF-IDF and quantized MiniLM reproduced precision, recall and MRR from the published search evaluation. Timing and workload measurements have independent samples.
- The local catalog preview found 100 products, 100 inventory rows, 5 categories, 20 subcategories, 22 brands, 3 banners, 0 stored settings documents and 6 draft regulations. Cloud destinations require configured credentials and authorization. The application currently serves the settings defaults.
- The release-file audit used an isolated local Git index. The root workspace has no Git history. The staged scan found no matching credential signatures after excluding private files. The largest candidate was the synthetic inventory CSV at about 1.98 MB. The three YAML workflows parsed successfully. GitHub-hosted workflow execution awaits repository setup.

Test writes used only isolated `winestore_test_db` collections. The browser fixture snapshots only seeded fictional catalog data within each worker and copies it into new collections per test. It provisions fresh test accounts and sessions each time. Existing production checkout restrictions, synthetic demo paths, customer ownership and administrator permissions are in the regression suites. Hosted Atlas, Cloudinary, SMTP, Render, FastAPI and Vercel checks await credentials, authorized destinations and live services. The optional AI Docker file is prepared for the selected runtime. Container execution awaits a Docker environment.

| Verification | Final result |
| --- | --- |
| Backend | 107 passed, including all 103 existing cases and four new cases for rating pagination, AI upstream response bounds, secret validation and the release-index scanner. The count includes six tests against the isolated replica set. |
| Python | 17 passed, including the existing 16 cases and a new readiness test for configured credentials and trusted artifacts. Starlette emitted its test-client deprecation warning. |
| Angular | 10 unit tests passed. TypeScript checks, the staging build and the production build passed. |
| Playwright | 16 passed against the production build with Vercel security headers applied locally. The four release tests check 64 direct route visits across public pages, the customer account and administrator workspace. Responsive regressions cover 375, 768, 1024 and 1440 px. |
| Total | **150 passed, zero failures** across the final local runs. |

### Phase 11 performance observations

| Measurement | Before | After |
| --- | ---: | ---: |
| Angular initial bundles, raw | 300.80 kB | 307.11 kB |
| Angular initial bundles, estimated transfer | 84.62 kB | 86.82 kB |
| Public layout route bundle, raw | 24.35 kB | 18.90 kB |
| Public layout route bundle, estimated transfer | 6.81 kB | 5.34 kB |
| Catalog listing, median and p95 | 368.6 / 695.6 ms | 614.5 / 2,458.0 ms |
| Semantic API, median and p95 | 144.5 / 339.8 ms | 83.0 / 204.8 ms |

Angular moved the 5,859-byte support widget into an optional chunk and added framework deferral code to the initial bundles. The audited production output contained 99 HTML, CSS, JSON and JavaScript assets. A scan found no loopback URLs or private AI or storage credentials. The admin layout and chart components remain lazy route assets.

API samples used 15 timed local requests per endpoint after three warm-up requests, with separate service processes and variable background load. The ordinary catalog result was slower in this sample. The query change reduces the number of products examined by review aggregation on pages sorted independently of their ratings. These observations need a controlled staging benchmark before estimating hosted latency gains. The historical model benchmark still measures ranking separately from gateway requests.

The local placeholder route returned HTTP 200 for a 403-byte asset with a one-day public cache lifetime. The editorial image is a 181,916-byte WebP file. One warmed local FastAPI worker peaked at 162.2 MiB of working set while serving catalog search. Confirm capacity, images and cold-start timing on the selected staging hosts.

### Phase 11 file inventory

| Area | Created or updated |
| --- | --- |
| Express and catalog | `backend/config/environment.js`, `backend/routes/aiRoutes.js`, `backend/services/aiClient.js`, `backend/services/searchService.js`, `backend/package.json`, `backend/tests/phase11.test.js` |
| Angular and browser verification | `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/app/layouts/public-layout/public-layout.component.ts`, `frontend/src/app/shared/components/support-chat/support-chat.component.ts` and `.html`, `testing/e2e/fixtures.ts`, `testing/e2e/playwright.config.ts`, and `testing/e2e/release.spec.ts`. Playwright regenerates `documentation/screenshots/admin-dashboard.png`, `customer-dashboard.png`, `storefront-375.png`, and `storefront-1440.png`. |
| Python and hosting | `ai-services/app.py`, `ai-services/requirements.txt`, `ai-services/requirements-runtime.txt`, `ai-services/tests/test_ai.py`, `ai-services/.gitignore`, `ai-services/.dockerignore`, `deployment/Dockerfile.ai`, and `.github/workflows/backend-ci.yml`, `frontend-ci.yml`, and `python-ci.yml` |
| Release tools and API examples | `testing/check-release-index.cjs`, `testing/postman/winestore.postman_collection.json` |
| Documentation | `README.md`, `documentation/` files `project-overview.md`, `requirements.md`, `system-architecture.md`, `database-design.md`, `api-documentation.md`, `installation-guide.md`, `deployment-guide.md`, `security-documentation.md`, `testing-report.md`, `ai-ml-documentation.md`, `model-evaluation.md`, `dataset-documentation.md`, and `release-checklist.md` |

## Phase 10 AI and machine learning

Verification used Python 3.12.10, Node.js 24.11.1, npm 11.6.0, Windows, local MongoDB and headless Chromium. MongoDB assertions and the browser test fixtures wrote only to uniquely suffixed collections in `winestore_test_db`. The live checks used read-only catalog requests and retrieval-based website help against the development service.

| Check | Result |
| --- | --- |
| Model training | Ran the forecast and sentiment training pipelines and the TF-IDF and MiniLM benchmark. Both notebooks executed through training and example inference in a separate workspace output directory. |
| Python | 16 passed. Covers input validation, token checks, health, approved help and injection resistance, search refresh, forecast reproducibility, dataset splits, sentiment, and missing or altered artifacts. |
| Backend | 103 passed across the standalone and replica checks, including 7 Phase 10 tests. AI-specific tests verify allowlisted catalog data, authoritative price and visibility, timeout fallback, administrator authorization, simulated order ownership, and published review scoping. |
| Angular | 10 unit tests passed, including shared status fallback and bearer-token scoping for account-specific chat. TypeScript and the production build passed. Initial bundles totaled 300.80 kB raw and 84.62 kB estimated transfer. A scan of 97 production browser assets found no private AI service URL or credential references. |
| Playwright | 12 passed against the production bundle, including all 10 prior regressions. The new tests verify semantic URL state and keyword fallback, mobile help and clearing the conversation, and administrator charts and review labels using controlled AI responses. |
| Live three-service check | FastAPI reported all four capabilities ready. At a 375 px viewport, Angular used its local proxy for semantic search, retrieved a password recovery answer and cleared the conversation without browser errors. Direct FastAPI inference verified the forecast and the sentiment 1.1 model. |

The benchmark and synthetic holdout metrics are in the [model evaluation](model-evaluation.md). The test service can run without the optional embedding runtime. The Python test runner reported a Starlette test-client compatibility deprecation warning. The [deployment guide](deployment-guide.md#future-private-ai-service-deployment) covers pending hosted verification.

Final result across the suites was 141 passed and zero failures, including all 114 Phase 9 regression cases. Development still contains 100 fictional products and 100 inventory records.

### Phase 10 file inventory

| Area | Created or completed |
| --- | --- |
| Python app and environment | `ai-services/app.py`, `config.py`, `schemas.py`, `.env.example`, `requirements.txt`, `requirements-embeddings.txt` |
| Python routes | `ai-services/routes/` files `search_routes.py`, `chatbot_routes.py`, `forecast_routes.py`, `sentiment_routes.py` |
| Python services | `ai-services/services/` files `semantic_search.py`, `chatbot.py`, `inventory_forecasting.py`, `sentiment_analysis.py`, `artifacts.py`, `embeddings.py` |
| Data and scripts | `ai-services/datasets/` files `products.csv`, `inventory_history.csv`, `reviews.csv`, `search_queries.csv`, `support_knowledge.json`. `ai-services/scripts/` files `export_catalog.py`, `generate_datasets.py`, `review_holdout.py`, `train_models.py`, `download_embeddings.py`, `evaluate_search.py`. |
| Notebooks and models | `ai-services/notebooks/inventory_forecasting.ipynb`, `sentiment_analysis.ipynb`. `ai-services/models/` contains `forecast.joblib`, `forecast.json`, `sentiment.joblib`, `sentiment.json`, and `search-evaluation.json`. |
| Express | `backend/config/ai.js`, `backend/services/aiClient.js`, `backend/controllers/aiController.js`, `backend/routes/aiRoutes.js` |
| Angular | `frontend/src/app/core/services/ai.service.ts`, `frontend/src/app/shared/components/support-chat/` component, HTML and SCSS, `frontend/src/app/features/admin/ai/` component and HTML |
| Tests and docs | `ai-services/tests/test_ai.py`, `backend/tests/phase10.test.js`, `testing/e2e/ai.spec.ts`, `documentation/ai-ml-documentation.md`, `documentation/model-evaluation.md`, `documentation/dataset-documentation.md` |

| Area | Updated |
| --- | --- |
| Repository and Express integration | `.gitignore`, `backend/.env.example`, `backend/package.json`, `backend/config/environment.js`, `backend/routes/index.js`, `productRoutes.js`, `adminRoutes.js`, and `backend/services/searchService.js` |
| Angular integration | `frontend/src/app/layouts/public-layout/public-layout.component.ts`, `features/products/all-products/catalog.component.ts` and `.html`, `features/admin/admin.routes.ts`, `admin-records.component.ts` and `.html`, `dashboard/dashboard.component.ts` and `.html`, `analytics/overview/admin-analytics.component.ts`, and `app.component.spec.ts` |
| Documentation and browser fixture | `README.md`, `documentation/system-architecture.md`, `api-documentation.md`, `installation-guide.md`, `deployment-guide.md`, `testing-report.md`, and `testing/e2e/fixtures.ts`. Existing browser captures regenerate during Playwright. |

## Phase 9 cloud preparation

Verification ran on Windows using Node.js 24.11.1, npm 11.6.0, local MongoDB and headless Chromium. Test writes used suffixed collections in the loopback `winestore_test_db`. The replica-specific suite used a separate local MongoDB 8.2 replica set. The development database was used for read-only catalog previews and a health and catalog smoke check.

| Check | Verified result |
| --- | --- |
| Backend regressions | 80 passed across phases 2–7. |
| Phase 9 standalone integration | 10 passed. Covers environment isolation, TLS and startup guards, CORS and CSRF, login and secure refresh rotation through a loopback proxy, distributed leases and counters, backup, replay, catalog indexes and cloud image handling with a test provider. |
| Phase 9 replica integration | 6 passed. Covers inventory and audit rollback with retry, subcategory concurrency, default addresses, simulated order and payment consistency, account access rollback, and banner audit rollback. |
| Angular unit tests | 8 passed, including URL normalization and acceptance of approved local or HTTPS image URLs. |
| Production-bundle browser integration | 10 passed with the Vercel headers applied locally. Covers Angular route reloads, guards, authentication restoration, catalog, responsive layouts, and simulated customer and admin workflows. |
| TypeScript and Angular builds | TypeScript, staging and production builds passed. Each build's initial bundles total 300.09 kB raw and 84.46 kB estimated transfer. A scan of 94 production text assets found no database credentials, Cloudinary secrets or development host endpoints. |
| Local migration and health | Both read-only previews passed. The catalog reported 5 categories, 20 subcategories, 22 brands, 100 products, 100 inventory records, 3 banners, 0 store settings records and 6 draft rules. The media preview reported 0 eligible local generated files. Local API health reported MongoDB connected and the catalog responded successfully. |
| Dependency and source review | Full npm audits reported zero vulnerabilities in both projects. A signature scan of 418 source and configuration files found placeholders and test fixtures. Representative secret, backup, upload and build paths matched the Git ignore rules in an isolated check. The project directory has no Git history to inspect. |

The final passing runs account for 114 automated tests with zero failures. The proxy cookie assertion was updated to accept valid attribute ordering. The startup test was rerun with configuration checked before loading the application and a longer timeout for the child process.

Actual Atlas connectivity, destination comparison and transfer, Cloudinary delivery, real SMTP, and Render and Vercel behavior await configured services. The loopback proxy exercises cookie forwarding and the browser suite uses the production frontend with local test credentials. GitHub workflow execution awaits a connected repository. The [deployment guide](deployment-guide.md) gives the staging verification sequence.

### Phase 9 file inventory

| Area | Added files |
| --- | --- |
| Backend configuration and coordination | `backend/config/environment.js`, `backend/config/transactions.js`, `backend/models/ImageCleanup.js`, `backend/models/RuntimeLease.js`, `backend/models/RuntimeQuota.js`, `backend/services/runtimeLeaseService.js` |
| Migration | `database/catalog-migration.js`, `database/migrate-images.js` |
| Tests | `backend/tests/phase9.test.js`, `backend/tests/phase9-replica.test.js` |
| CI and frontend hosting | `.github/workflows/backend-ci.yml`, `.github/workflows/frontend-ci.yml`, `frontend/vercel.json`, `frontend/scripts/vercel-hosting.cjs`, `frontend/src/environments/environment.staging.ts` |

| Area | Updated files |
| --- | --- |
| Setup and dependencies | `.gitignore`, `backend/.gitignore`, `frontend/.gitignore`, `backend/.env.example`, backend and frontend `package.json` and `package-lock.json` |
| Server and providers | `backend/app.js`, `backend/server.js`, `backend/config/cloudinary.js`, `backend/config/db.js`, `backend/config/email.js`, `backend/jobs/stockAlertJob.js`, `database/indexes.js` |
| Controllers | `backend/controllers/` files `addressController.js`, `authController.js`, `bannerController.js`, `catalogTaxonomyController.js`, `reviewController.js`, `settingsController.js`, `userController.js` |
| Middleware, routes, seeding and validation | `backend/middleware/` files `auditMiddleware.js`, `csrfMiddleware.js`, `errorMiddleware.js`, `rateLimitMiddleware.js`. `backend/routes/` files `adminRoutes.js`, `authRoutes.js`, `orderRoutes.js`, `userRoutes.js`. `backend/seeders/` files `adminSeeder.js`, `seed.js`. `backend/validators/` files `categoryValidator.js`, `productValidator.js`, `userValidator.js`. |
| Services | `backend/services/` files `adminDataService.js`, `authService.js`, `customerAccessService.js`, `emailService.js`, `imageService.js`, `managementOperationService.js`, `orderService.js`, `paymentSimulationService.js`, `productService.js`, `subcategoryLock.js` |
| Angular and browser fixture | `frontend/angular.json`, `frontend/src/environments/environment.prod.ts`, `frontend/src/app/core/services/api.service.ts`, `frontend/src/app/app.component.spec.ts`, `testing/e2e/fixtures.ts` |
| Documentation | `README.md` and `documentation/` files `installation-guide.md`, `deployment-guide.md`, `system-architecture.md`, `database-design.md`, `security-documentation.md`, `testing-report.md` |
| Browser-generated captures | `documentation/screenshots/` files `admin-dashboard.png`, `customer-dashboard.png`, `storefront-1440.png`, `storefront-375.png` |

## Phase 8 baseline

### Environment and isolation

The implementation was validated on Windows with Node.js 24.11.1, npm 11.6.0, Angular 21.2.27, Angular CLI 21.2.32, TypeScript 5.9.3, Angular CDK 21.2.14, RxJS 7.8.2, Chart.js 4.6.3, Lucide Angular 0.577.0, Vitest 4.1.12 and Playwright 1.65.2.

Backend and browser mutations use collections scoped to each test run in `winestore_test_db`. The Playwright fixture starts a loopback server with the actual Express app, serves the compiled Angular application, and creates randomized session credentials and temporary uploads and mail. The fixture asserts the database name and collection suffix before teardown. Development smoke checks use public reads at `http://localhost:4200`.

The final database check found zero Phase 8 fixture collections in `winestore_test_db` after cleanup. The development database contained 100 fictional products, 100 inventory records and one administrator.

### Commands

| Check | Directory and command |
| --- | --- |
| TypeScript and Angular template checking | `frontend` · `npm.cmd run typecheck` |
| Production build | `frontend` · `npm.cmd run build` |
| Angular unit tests | `frontend` · `npm.cmd test` |
| Playwright integration | `frontend` · `npm.cmd run test:e2e` |
| Backend regression | `backend` · `npm.cmd test` |
| Protected subcategory listing regression | `backend` · `npm.cmd run test:phase4` |

### Verified results

| Check | Result |
| --- | --- |
| Production build | Passed. Initial bundles total 299.96 kB raw and 84.39 kB estimated transfer. |
| TypeScript and Angular template checking | Passed. |
| Angular unit tests | 7 passed. |
| Playwright browser integration | 10 passed in headless Chromium. Administrator viewport checks passed at all four target widths. |
| Backend regression | 80 passed. The Phase 4 rerun passed all 11 catalog tests, including the protected subcategory lookup assertions. |
| Live Chromium smoke | Homepage, search and product details passed through the development proxy with zero unexpected network failures or browser console errors. |
| Responsive smoke | 375, 768, 1024 and 1440 px fit the viewport. The mobile storefront menu opened and closed by keyboard. |

### Coverage

- Angular unit tests cover single-flight token refresh, CSRF headers and cookie options, resource ownership errors, recoverable idempotency-key reuse, rate-limit handling, exact INR, zero-valued stock corrections and chart empty states.
- Playwright exercises guest catalog and search, URL state, responsive controls, login, registration with a real test mail code, account and administrator guards, session restoration, customer dashboard and owned operations, wishlist and cart writes, disabled checkout and the enabled test-fixture order workflow, administrator navigation and reports, product creation, inventory changes and pricing.
- The suite tracks uncaught browser errors, unexpected HTTP failures and request failures. Deliberate ownership and checkout denials are asserted separately. Responsive tests measure horizontal page overflow at 375, 768, 1024 and 1440 pixels.
- The 80 backend regression tests cover account and security controls, fixture seeding, catalog, inventory and pricing recovery, customer operations, and administrator workflows. The Phase 4 rerun adds an assertion for inactive subcategories in the protected listing and a guest authorization check without increasing the number of backend tests.

### Screenshots

- [Storefront, 1440 px](screenshots/storefront-1440.png)
- [Storefront, 375 px](screenshots/storefront-375.png)
- [Product details](screenshots/product-details.png)
- [Customer dashboard](screenshots/customer-dashboard.png)
- [Administrator dashboard](screenshots/admin-dashboard.png)

The customer and administrator captures use fictional Playwright data. The current browser route and endpoint inventory is in the [frontend integration checklist](frontend-integration.md).
