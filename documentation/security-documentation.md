# Winestore backend security

## Authorization and sessions

Administrator routes verify a bearer JWT, its current server-side session, and the active administrator role. Customer resources are either filtered by authenticated ownership or checked through the existing ownership middleware. Administrator and customer inbox operations use the authenticated recipient. Admin views allowlist customer fields and omit password hashes, reset and verification challenges, and refresh sessions. Account changes that affect access are journaled and block a customer in the same database write that revokes their sessions.

Bearer-authorized requests use the `Authorization` header. Login, refresh, and logout verify the exact request origin and required CSRF header. Vercel forwards same-origin `/api` traffic to Render. Production refresh cookies are host-only with path `/api/auth` and attributes `Secure`, `HttpOnly` and `SameSite=Lax`. CORS uses `FRONTEND_URL` plus configured exact origins. Production uses database-backed API and authentication limits and `Cache-Control: private, no-store`. Configure the trusted ingress hop count and verify forwarded client identity.

One partial unique index permits a single administrator. The seed process provisions the administrator. Production bootstrap requires a strong password of at least 16 characters. The existing production login minimum is 12 characters. Keep bootstrap values and independent JWT signing secrets in the deployment's secret store. Profile updates reauthenticate, and `/api/auth/change-password` is the authenticated credential rotation path.

## Data validation and reporting

Writes use explicit request field allowlists. Queries use validated IDs, safe date parsing, and escaped literal search strings. Framework error responses omit database errors and stack traces. Production logs use route categories and generic error classes. Helmet controls API browser headers, and the frontend hosting configuration adds CSP and clickjacking protection. Audit logs record approved before/after fields, actor, target, reason, and time. Public routes have no audit editing operations. CSV exports quote each field, neutralize formula-leading text, and omit customer credentials and unnecessary export identifiers.

Banner and product uploads use the same file size, format signature and decoder checks. Uploaded JPEG, PNG and WebP images are re-encoded before they reach local storage or a signed Cloudinary upload. Bundled SVG placeholders remain available. Uploads accept raster formats only. Banner destinations must be internal. Profile, brand and store images accept validated HTTPS delivery URLs. The cleanup journal checks references before deleting an object within the app's product or banner namespaces.

## Simulation and regional safeguards

New demo checkout is restricted to explicitly enabled development or test environments. Server-side account, region, age, catalog and synthetic-address checks precede checkout. The settings API accepts presentation flags and notification preferences independently of runtime checkout controls. Region management writes drafts and invalidates verification after a substantive change. Verification metadata remains an audit record. Eligibility requires a verified, allowed, currently effective rule. Test-only verified fixtures use fictional territories.

Administrator order progression, cancellation, refunds, and voids manipulate only recorded simulated transactions. Status changes use the existing order workflow and inventory journal. Idempotency keys fence repeated requests. The API accepts no payment credentials and performs no external payment, delivery, or fulfillment calls.

## Production and Atlas preparation

Production validates its authenticated remote TLS MongoDB URI, independent signing secrets, Cloudinary credentials, authenticated SMTP, and exact HTTPS site origins before readiness. Use a database-scoped `readWrite` Atlas user restricted to the intended cluster and restrict allowed source IPs. Tests always select loopback storage in `winestore_test_db`. Keep `DEMO_CHECKOUT_ENABLED` false in production. Startup rejects an enabled flag and the checkout handler independently enforces the production restriction.

Production SMTP uses authenticated TLS or required STARTTLS. Verification and recovery codes are delivered to account email addresses. The file outbox is available only in development and tests. Password reset, password changes and email changes also trigger security notices. Application logs record generic delivery errors. Keep the private environment files, generated media, database backups and development mail outside version control. [Deployment and secret setup](deployment-guide.md)

Replica-set transactions, shared database leases and the existing durable recovery markers protect sensitive multi-document workflows and replays. Catalog migration excludes customer, administrator, authentication and operational history data. [Database recovery and deployment design](database-design.md)

## Phase 11 release security

Production startup rejects common placeholder signing strings and still requires independent JWT secrets. Express marks chat, service status and catalog bridge responses as private with `no-store`. Its FastAPI client refuses redirects, bounds the response to 2 MB, and keeps the existing time limit and keyword fallback. Passwords are bcrypt-hashed and password reset, password change, blocking and logout continue to revoke the affected sessions. Existing source validation escapes literal catalog patterns, and the API allowlists fields before building database queries. Angular interpolates user and retrieved text and uses the configured browser content security policy.

The dependency audit found advisories in Angular's transitive CSS parser and Python's dotenv and pytest packages. The release pins the fixed versions and keeps the Angular major version. The release index check reads staged blobs, reports possible credentials by file and category, and verifies file sizes. It supplements review of repository history if history exists. [Security audit and results](testing-report.md#phase-11-release-verification)
