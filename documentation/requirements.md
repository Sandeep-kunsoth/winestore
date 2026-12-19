# Winestore requirements

| Area | Supported behavior |
| --- | --- |
| Public storefront | Database-backed homepage, catalog, filters, product details and policy pages. Keyword search operates independently of the optional AI service. |
| Accounts | Registration, email verification, login, password recovery, password change and revocation. Refresh stays in a scoped HttpOnly cookie and account requests are owner-scoped. |
| Shopping and customer operations | Wishlist, cart, addresses, product reviews, notifications, support tickets and simulated order history. Local demo checkout requires configured synthetic eligibility and remains disabled in hosted deployments. |
| Administration | Single administrator, catalog and taxonomy management, append-only operational audit visibility, stock and price changes, banners, content settings, manual moderation and simulated order administration. |
| AI | Optional semantic search, fixed sourced chatbot help, 7-, 14- and 30-day fictional demand estimates, and advisory review classification. |
| Data integrity | Stable product IDs, integer paise, input validation, atomic updates, unique indexes, transactions where supported, and replay-safe recovery. |
| Privacy and transport | First-party refresh cookies, production HTTPS, exact CORS origins, CSRF checks, secret-managed configuration and rate limiting. Python receives public catalog fields or approved inference inputs through Express. |
| Quality | Isolated test collections, no production database access in CI, responsive and accessible routes, build verification and hosted validation after authorization. |

## Local prerequisites

Use the verified Node.js 24.11.1 and Python 3.12.10 toolchain, MongoDB with a loopback listener, and a Playwright-supported Chromium installation. The core MEAN application runs with AI disabled. A standalone database supports local development, and MongoDB replica-set support is required in production. [Installation guide](installation-guide.md)

## Hosting prerequisites

A private repository, authorized hosting destinations, scoped Atlas credentials, signed Cloudinary server credentials, authenticated SMTP, independent signing secrets and an exact frontend origin are needed for staged rollout. Enabled AI also needs an HTTPS origin, private service token and the trusted model bundle. Environment and account setup are listed in the [deployment guide](deployment-guide.md).
