# Local installation

Start MongoDB on `127.0.0.1:27017`. Use Node.js 24.x or a compatible 22.x release (22.12 or later). The Angular CLI is installed in the frontend package. The UI uses Angular 21 and TypeScript 5.9.

## Backend

From the repository root in PowerShell:

```powershell
Set-Location backend
npm.cmd ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Configure the required local signing secrets and, when initializing a new database, the administrator seeder variables in `backend/.env`. Set `FRONTEND_URL=http://localhost:4200`, `MONGODB_URI=mongodb://127.0.0.1:27017/winestore_db` and `IMAGE_STORAGE=local`. The server binds to `127.0.0.1:5000` by default. Leave `DEMO_CHECKOUT_ENABLED` disabled for ordinary development. Use `npm.cmd run dev` for Node's watch mode.

With MongoDB running:

```powershell
npm.cmd run seed:all
npm.cmd start
```

On an empty local database the seed command publishes the bundled 198-product demo and initializes synthetic stock. A root `catalog-products.txt` takes precedence if supplied and uses the separate draft and verification workflow. Reruns preserve existing administrator credentials, prices and stock. To upgrade the original 100-product installation, use the [catalog preview and replacement commands](catalog-replacement.md). With SMTP unset in local development, look in `backend/logs/dev-mail` for verification and password reset codes. Keep local mail out of shared artifacts.

## Frontend

From the repository root in a separate PowerShell window:

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd start
```

Use [http://localhost:4200](http://localhost:4200) in the browser. Keep the browser origin identical to `FRONTEND_URL` for sign-in and refresh. The development proxy forwards `/api/**` and `/uploads/**` to `http://127.0.0.1:5000`. Components use the settings in `src/environments`. The production build expects a same-origin reverse proxy for those routes and a SPA fallback for client URLs. Use HTTPS when serving a production backend because the refresh cookie is Secure in that mode.

## Automated verification

In `frontend`:

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:staging
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

To use locally installed Microsoft Edge, set `$env:WINES_PLAYWRIGHT_CHANNEL='msedge'` before the Playwright command. The browser suite serves the production bundle from `frontend/dist/winestore/browser`. It starts its own loopback API and seeds uniquely suffixed collections in `winestore_test_db`. Keep MongoDB running. The usual Angular and API servers can coexist because the test server selects an available loopback port.

In `backend`:

```powershell
npm.cmd test
npm.cmd run db:migrate -- --preview
npm.cmd run images:migrate -- --preview
```

The preview commands read the local development catalog and generated media paths. Run them without migration target credentials to preview the source only.

The optional replica tests require a disposable single-member replica set called `winestore_ci` on `127.0.0.1:27029`, separate from the normal MongoDB process. The backend workflow includes its provisioning commands. After the replica elects a primary, run from `backend`:

```powershell
$env:WINES_TEST_REPLICA='1'
npm.cmd run test:phase9:replica
Remove-Item Env:WINES_TEST_REPLICA
```

The tests check the replica-set identity before using suffixed collections in `winestore_test_db`. See the [backend CI workflow](../.github/workflows/backend-ci.yml) and [deployment guide](deployment-guide.md) for provisioning.

See [the test report](testing-report.md) for coverage and [the frontend integration checklist](frontend-integration.md) for routes and API mappings.

## Optional Python AI service

Use Python 3.12.10, the version used for verification. From the repository root, prepare the private configuration:

```powershell
$aiToken = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Store the generated token as `AI_SERVICE_TOKEN` in the ignored `backend/.env` and `ai-services/.env` files. In the backend set `AI_ENABLED=true` and `AI_SERVICE_URL=http://127.0.0.1:8000`. In Python, configure `AI_BACKEND_URL=http://127.0.0.1:5000` and use defaults from `ai-services/.env.example` for the catalog timeout and refresh interval. Keep the token out of shell output and source control. Start or restart the backend from its directory with `npm.cmd start`, and start Angular from `frontend` with `npm.cmd start`.

From `ai-services` in a separate PowerShell window:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --no-access-log
```

Check `http://127.0.0.1:8000/health` for model readiness. In the app, open a catalog search and choose **Semantic search**, or open **Website help**. Sign in as an administrator to view `/admin/analytics/ai`. For local tests, run `python -m pytest -q` in the Python environment. If Windows restricts the default temporary directory, pass `--basetemp` with a new workspace-local directory under `.pytest_cache`. [Model retraining](ai-ml-documentation.md#training-and-model-files)

Local inference and training use the pinned model-serving dependencies from `requirements-runtime.txt`. The regular development requirements add pytest. Use `/ready` to check that Python has loaded the required assets and `/health` to check whether the live search index is ready. Docker hosting is optional. [Hosting configuration](deployment-guide.md#future-private-ai-service-deployment)
