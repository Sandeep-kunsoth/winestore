# Winestore architecture

| Layer | Responsibility |
| --- | --- |
| Angular storefront | Public navigation, catalog, search, product pages, and editorial homepage backed by MongoDB data through Express |
| Angular account workspace | Reactive authentication forms, account dashboard, private resources and demonstration checkout |
| Angular administration | Lazy routes, validated management forms, CSV workflows, Chart.js, server metrics and reports |
| Express and MongoDB | Authentication, authorization, ownership, catalog and inventory rules, monetary snapshots, simulation guard and persistence |

```mermaid
flowchart LR
  Browser[Angular browser app] -->|Same-origin API| Express[Express gateway]
  Express -->|Catalog and account operations| Mongo[(MongoDB)]
  Express -->|Signed uploads| Images[Cloudinary]
  Express -->|Verification and security mail| SMTP[SMTP]
  Express -->|Authenticated AI calls| Python[FastAPI]
  Python -->|Public catalog projection| Express
  Python --> Artifacts[Approved local model artifacts]
  Images -->|HTTPS media| Browser
```

The Angular application is standalone. Feature routes load their components on demand. Shared table, form, chart, notification and dialog components preserve consistent interaction patterns. API services own endpoint construction, query encoding, and response projection. Feature components render errors, loading, empty and success states from those services.

In development, Angular forwards browser requests from `localhost:4200` to Express at `127.0.0.1:5000`. This keeps browser requests same-origin and preserves the `Origin` value used by backend CSRF validation. The staging and production bundles also use same-origin `/api` and `/uploads` routes. The Vercel configuration rewrites them to the approved Render origin and serves `index.html` for Angular routes. `/api` returns API envelopes or export files. `/uploads` serves approved local media in development and bundled placeholders in hosted environments. Cloudinary serves managed images directly over HTTPS.

## Sessions and data integrity

Access tokens live in memory. The server sets the refresh cookie with `HttpOnly`, `SameSite=Lax`, the `/api/auth` path and `Secure` in production. Login, refresh and logout include credentials and the required custom CSRF header. A non-sensitive sign-in marker helps the client decide when to attempt restoration. A shared request coordinates refresh within a tab, and Web Locks serialize cookie operations across supporting browser tabs.

The backend enforces every role and resource-owner rule. The frontend guards improve navigation and preserve intended customer destinations. Stock, pricing and demo-order operations carry keys derived from a persisted random UUID per submitted payload and operation scope. Retries of an unresolved operation reuse its key within the same tab. When a mutation reports a batch with mixed outcomes, the UI shows the server's row results.

The backend owns prices, totals, reservations, eligibility and allowed order transitions. INR display uses integer paise and preserves exact values in readable metrics and tables. Chart.js receives numbers for plotting, while chart tables and tooltips show exact values supplied by the server. Dashboard and analytics charts show empty states for zero or absent observations.

## Runtime and operations

Express retains the existing standalone MongoDB recovery workflows. On a replica set or sharded deployment it commits related writes with a shared session and a bounded transaction. Durable workflow markers still coordinate stock reservations, order lifecycle, notifications and replay across restarts. A renewable database lease assigns maintenance to one worker at a time. Production rate limits use shared MongoDB counters.

Production readiness requires an authenticated TLS MongoDB connection with transaction support, index provisioning, secured Cloudinary configuration, authenticated SMTP, independent token signing secrets, and exact trusted origins. SMTP handles verification, password recovery and security notices. Hosted checkout stays disabled. The service handles termination by draining HTTP and active maintenance work before closing MongoDB.

The Phase 9 configuration has been exercised using local standalone MongoDB, a local replica set, and a production Angular bundle with the hosting CSP. Hosted routing and external services require their own staging verification. See the [database design](database-design.md), [security documentation](security-documentation.md), [frontend route checklist](frontend-integration.md) and [deployment guide](deployment-guide.md).

## Optional AI inference

Angular routes every search, chatbot and administrator AI request through Express. Express enforces authentication, administrator roles, order ownership, request limits, and bounded upstream timeouts. It sends approved inference inputs to FastAPI using a private service token. FastAPI pulls a public catalog projection through a token-authenticated Express endpoint and keeps its content index in memory. Express loads current product prices and availability and filters out hidden records when preparing results.

FastAPI runs the search index, public help retriever and two persisted model pipelines. It has no database connection. Customer-specific simulated order information stays inside Express. Administrator endpoints classify published review text and return forecasts and model metadata. The feature flag defaults to disabled, and Angular defers the chat component until the public gateway enables it. The gateway bounds AI response size and time. A search can switch to keyword results during an outage, and other AI tools expose their availability independently of the core application. [AI implementation](ai-ml-documentation.md)
