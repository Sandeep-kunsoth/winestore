from fastapi import APIRouter, HTTPException, Path, Request

from services.inventory_forecasting import forecast

router = APIRouter(prefix="/forecast")


def loaded(request):
    model = request.app.state.forecast
    if model is None:
        raise HTTPException(503, "Forecast model is unavailable.")
    return model


@router.get("/summary")
def summary(request: Request):
    return forecast(*loaded(request))


@router.get("/{sku}")
def product_forecast(request: Request, sku: str = Path(pattern=r"^[A-Z0-9-]{2,64}$")):
    try:
        return forecast(*loaded(request), product=sku)
    except KeyError:
        raise HTTPException(404, "This product has no synthetic training history.") from None
