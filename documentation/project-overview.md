# Winestore project overview

Winestore is an academic beverage catalog with separate storefront, customer, and administrator workflows. The portfolio demonstrates full-stack development, secure API design, database consistency, test isolation, and the integration of local machine learning.

## Technology

| Layer | Stack |
| --- | --- |
| Storefront and administration | Angular 21, TypeScript, RxJS, Chart.js |
| API and operations | Node.js 24, Express 5, Mongoose, MongoDB |
| AI inference | Python 3.12, FastAPI, scikit-learn, pandas, Joblib |
| Verification | Node test runner, Angular Vitest, pytest, Playwright, MongoDB replica set |
| Proposed hosting | Vercel, Render, MongoDB Atlas, Cloudinary and SMTP |

## Workflows

- Customers browse a fictional catalog, maintain an account, use a cart and wishlist, and view simulated order activity. The catalog has real database-backed stock quantities, and price calculations preserve integer paise throughout.
- The administrator manages product taxonomy, inventory, pricing, banners, account access and manual review moderation. MongoDB transactions and recoverable operations protect multi-document changes. Audit history records the approved operational events.
- Winestore offers semantic catalog search, sourced public website help, and experimental inventory forecasts and review sentiment. Express owns authentication, current pricing and order ownership. Python runs the model pipelines without database credentials.

See the [architecture diagram](system-architecture.md), [database design](database-design.md), and [measured results](model-evaluation.md).

## Screenshots

| Storefront | Administrator |
| --- | --- |
| ![Winestore fictional beverage catalog on desktop](screenshots/storefront-1440.png) | ![Administrator dashboard using isolated browser fixtures](screenshots/admin-dashboard.png) |

[Mobile storefront](screenshots/storefront-375.png) · [Product detail](screenshots/product-details.png) · [Customer dashboard](screenshots/customer-dashboard.png)

## Resume description

Built Winestore, an Angular, Express, Node.js and MongoDB academic storefront with role-based access, rotating JWT sessions, and auditable inventory and pricing. Implemented MongoDB transactions and durable recovery for multi-document changes. Integrated a Python FastAPI service for semantic search, retrieval-based support, and synthetic-data forecasting and sentiment analysis. Verified the application with backend, Python, Angular and Playwright tests, and prepared Atlas, Cloudinary, Render and Vercel deployment configurations.

## Current limitations and follow-up

The catalog, orders and payments are academic simulations. Production checkout is disabled. Forecasting and sentiment are experimental estimates from synthetic datasets. Generalization to commercial demand and real reviews requires suitable independently collected data and new evaluation. English search labels cover the current fictional catalog. Cloud credentials, private GitHub setup, and an isolated hosted smoke test remain prerequisites for publication. The root license file is currently blank, so the project owner must choose source and dataset distribution terms before public publication. [Deployment checklist](release-checklist.md)
