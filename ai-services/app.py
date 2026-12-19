import asyncio
import hashlib
import hmac
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from config import MODELS, Settings
from routes import chatbot_routes, forecast_routes, search_routes, sentiment_routes
from services.artifacts import load_artifact
from services.chatbot import HelpChat
from services.semantic_search import LiveCatalog, deployed_encoder

LOG = logging.getLogger("winestore.ai")


def try_load(loader, name):
    try:
        return loader()
    except Exception as error:
        LOG.warning("%s unavailable: %s", name, type(error).__name__)
        return None


class PrivateService:
    def __init__(self, app, settings):
        self.app = app
        self.digest = hashlib.sha256(settings.token.encode()).digest() if settings.token else None
        self.capacity = asyncio.Semaphore(settings.in_flight)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or (scope["path"] in {"/health", "/ready"} and scope["method"] == "GET"):
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        supplied = headers.get(b"x-ai-service-token", b"")
        if not self.digest or len(supplied) > 128 or not hmac.compare_digest(self.digest, hashlib.sha256(supplied).digest()):
            return await JSONResponse({"detail": "Service authentication required."}, status_code=401)(scope, receive, send)
        raw_length = headers.get(b"content-length", b"0")
        if len(raw_length) > 7 or not raw_length.isdigit() or int(raw_length) > 1_000_000:
            return await JSONResponse({"detail": "AI request too large."}, status_code=413)(scope, receive, send)
        if self.capacity.locked():
            return await JSONResponse({"detail": "AI service is busy."}, status_code=503)(scope, receive, send)
        received = 0

        async def bounded_receive():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > 1_000_000:
                raise HTTPException(413, "AI request too large.")
            return message

        async with self.capacity:
            return await self.app(scope, bounded_receive, send)


def create_app(settings=None, model_directory=MODELS, catalog_fetch=None):
    settings = settings or Settings.from_environment()

    @asynccontextmanager
    async def lifespan(app):
        app.state.chatbot = try_load(HelpChat, "Public help")
        app.state.forecast = try_load(lambda: load_artifact("forecast", model_directory), "Forecast model")
        app.state.sentiment = try_load(lambda: load_artifact("sentiment", model_directory), "Sentiment model")
        encoder = try_load(lambda: deployed_encoder(model_directory), "Optional search encoder")
        app.state.catalog = LiveCatalog(settings, fetch=catalog_fetch, encoder=encoder)
        task = None
        if settings.token:
            async def refresh_loop():
                while True:
                    await asyncio.to_thread(try_load, app.state.catalog.refresh, "Catalog index")
                    await asyncio.sleep(settings.ttl)
            task = asyncio.create_task(refresh_loop())
        try:
            yield
        finally:
            if task:
                task.cancel()

    app = FastAPI(title="Winestore AI", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.add_middleware(PrivateService, settings=settings)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request, _error):
        return JSONResponse({"detail": "Invalid AI request."}, status_code=422)

    @app.exception_handler(Exception)
    async def internal_error(_request, error):
        LOG.error("AI request failed: %s", type(error).__name__)
        return JSONResponse({"detail": "AI request could not be completed."}, status_code=503)

    @app.get("/health")
    def health(request: Request):
        state = request.app.state
        models = {"search": state.catalog.ready(), "chat": state.chatbot is not None,
                  "forecast": state.forecast is not None, "sentiment": state.sentiment is not None}
        return {"status": "ok" if settings.token and all(models.values()) else "degraded", "models": models}

    @app.get("/ready")
    def readiness(request: Request):
        state = request.app.state
        # The catalog refreshes once Express is reachable.
        ready = bool(settings.token and state.chatbot is not None and
                     state.forecast is not None and state.sentiment is not None)
        return JSONResponse({"status": "ready" if ready else "unavailable"}, status_code=200 if ready else 503)

    for router in (search_routes.router, chatbot_routes.router, forecast_routes.router, sentiment_routes.router):
        app.include_router(router, prefix="/v1")
    return app


app = create_app()
