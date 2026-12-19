from fastapi import APIRouter, HTTPException, Request

from schemas import SentimentInput
from services.artifacts import public_model

router = APIRouter(prefix="/sentiment")


def loaded(request):
    model = request.app.state.sentiment
    if model is None:
        raise HTTPException(503, "Sentiment model is unavailable.")
    return model


@router.post("")
def analyze(body: SentimentInput, request: Request):
    model, metadata = loaded(request)
    return {"labels": model.predict(body.texts).tolist(), "model": public_model(metadata)}


@router.get("/metadata")
def model_information(request: Request):
    _, metadata = loaded(request)
    return {"model": public_model(metadata)}
