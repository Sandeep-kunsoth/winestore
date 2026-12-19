import hashlib
import json
import logging
import re
from threading import Lock
from time import monotonic
from typing import Annotated, Literal

import httpx
import numpy as np
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter
from sklearn.feature_extraction.text import TfidfVectorizer

from config import MODELS

LOG = logging.getLogger("winestore.ai")
COUNTRIES = {"IN": "India Indian", "FR": "France French", "IT": "Italy Italian",
             "ES": "Spain Spanish", "US": "United States American", "AU": "Australia Australian",
             "ZA": "South Africa South African", "CL": "Chile Chilean", "AR": "Argentina Argentinian",
             "GB": "United Kingdom British Scottish", "DE": "Germany German", "JP": "Japan Japanese",
             "MX": "Mexico Mexican", "RU": "Russia Russian", "NL": "Netherlands Dutch",
             "IE": "Ireland Irish", "NZ": "New Zealand", "PT": "Portugal Portuguese",
             "BE": "Belgium Belgian", "CU": "Cuba Cuban", "PL": "Poland Polish"}
SYNONYMS = {
    r"\b(?:alcohol[\s-]*free|zero[\s-]*(?:proof|alcohol)|no alcohol|without alcohol|mocktails?)\b": " non-alcoholic ",
    r"\b(?:fizzy|bubbly|carbonated)\b": " sparkling ",
    r"\b(?:whiskey|scotch)\b": " whisky ",
    r"\b(?:citrusy)\b": " citrus ",
    r"\bsoft drink\b": " soft drink soda cool drinks ",
}


class CatalogRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: Annotated[str, Field(pattern=r"^[0-9a-f]{24}$")]
    sku: Annotated[str, Field(max_length=64, min_length=2)]
    name: Annotated[str, Field(max_length=160)]
    description: Annotated[str, Field(max_length=3000)]
    countryOfOrigin: Annotated[str, Field(pattern=r"^[A-Z]{2}$")]
    classification: Literal["alcoholic", "non-alcoholic"]
    brand: Annotated[str, Field(max_length=160)]
    category: Annotated[str, Field(max_length=160)]
    subcategory: Annotated[str, Field(max_length=160)]


CatalogRows = TypeAdapter(Annotated[list[CatalogRow], Field(max_length=5000)])


def normalize(text):
    for pattern, replacement in SYNONYMS.items():
        text = re.sub(pattern, replacement, text, flags=re.IGNORECASE)
    return re.sub(r"\bnon[\s-]+alcoholic\b", " zeroalco nonalcoholic ", text, flags=re.IGNORECASE)


def document(row):
    country = COUNTRIES.get(row.countryOfOrigin, row.countryOfOrigin)
    return normalize(f"{row.name} {row.name} {row.sku} {row.brand} {row.category} {row.subcategory} "
                     f"{row.subcategory} {country} {row.classification} {row.classification} {row.description}")


class SearchIndex:
    def __init__(self, rows, encoder=None):
        self.rows = tuple(rows)
        self.encoder = encoder
        self.vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True)
        texts = [document(row) for row in self.rows]
        self.matrix = (encoder.encode(texts) if encoder else self.vectorizer.fit_transform(texts)) if texts else None

    def rank(self, text):
        if self.matrix is None:
            return []
        query = normalize(text)
        if self.encoder:
            scores = self.matrix @ self.encoder.encode([query])[0]
            minimum = 0.20
        else:
            vector = self.vectorizer.transform([query])
            scores = (self.matrix @ vector.T).toarray().ravel()
            minimum = 0.00001
        zero = "zeroalco" in query.casefold()
        return [{"id": self.rows[i].id, "score": round(float(scores[i]), 6)}
                for i in np.argsort(-scores, kind="stable")
                if scores[i] >= minimum and (not zero or self.rows[i].classification == "non-alcoholic")]


class LiveCatalog:
    def __init__(self, settings, fetch=None, encoder=None):
        self.settings = settings
        self.fetch = fetch or self.fetch_catalog
        self.encoder = encoder
        self.index = None
        self.fingerprint = None
        self.checked_at = float("-inf")
        self.lock = Lock()

    def fetch_catalog(self):
        if not self.settings.token:
            raise ValueError("AI catalog is disabled.")
        with httpx.Client(timeout=self.settings.timeout, follow_redirects=False, trust_env=False) as client:
            with client.stream("GET", self.settings.backend + "/api/ai/internal/catalog",
                               headers={"X-AI-Service-Token": self.settings.token}) as response:
                response.raise_for_status()
                body = bytearray()
                for chunk in response.iter_bytes():
                    body.extend(chunk)
                    if len(body) > 20_000_000:
                        raise ValueError("Catalog size limit exceeded.")
        return json.loads(body)["data"]

    def refresh(self):
        with self.lock:
            if monotonic() - self.checked_at < self.settings.ttl:
                return self.index
            rows = CatalogRows.validate_python(self.fetch())
            if len({row.id for row in rows}) != len(rows):
                raise ValueError("Duplicate catalog identifier.")
            fingerprint = hashlib.sha256(CatalogRows.dump_json(rows)).hexdigest()
            if fingerprint != self.fingerprint:
                self.index = SearchIndex(rows, self.encoder)
                self.fingerprint = fingerprint
            self.checked_at = monotonic()
            return self.index

    def ready(self):
        return self.index is not None and monotonic() - self.checked_at <= self.settings.ttl * 2


def deployed_encoder(directory=MODELS):
    report = directory / "search-evaluation.json"
    if report.exists() and json.loads(report.read_text(encoding="utf-8"))["selected"] == "minilm-onnx":
        from services.embeddings import MiniLM
        return MiniLM(directory / "embeddings")
    return None
