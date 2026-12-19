import logging

import httpx
from fastapi import APIRouter, HTTPException, Request

from schemas import SearchInput

router = APIRouter()


@router.post("/search")
def search(body: SearchInput, request: Request):
    try:
        index = request.app.state.catalog.refresh()
    except (httpx.HTTPError, ValueError, RuntimeError, OSError, LookupError) as error:
        logging.getLogger("winestore.ai").warning("Catalog refresh failed: %s", type(error).__name__)
        raise HTTPException(503, "Catalog index temporarily unavailable.") from None
    return {"results": index.rank(body.query)}
