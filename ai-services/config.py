from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit
import math
import os
import re

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "datasets"
MODELS = ROOT / "models"
TOKEN = re.compile(r"[A-Za-z0-9_-]{43,128}")


def backend_origin(value: str) -> str:
    url = urlsplit(value)
    loopback = url.hostname in {"127.0.0.1", "localhost", "::1"}
    if (not url.hostname or value != f"{url.scheme}://{url.netloc}" or url.username or url.password
            or (url.scheme != "https" and not (url.scheme == "http" and loopback))):
        raise ValueError("AI_BACKEND_URL must be an HTTPS or loopback HTTP origin.")
    return value


@dataclass(frozen=True)
class Settings:
    token: str = field(default="", repr=False)
    backend: str = "http://127.0.0.1:5000"
    timeout: float = 3
    ttl: float = 20
    in_flight: int = 4

    @classmethod
    def from_environment(cls):
        load_dotenv(ROOT / ".env")
        token = os.getenv("AI_SERVICE_TOKEN", "")
        if token and (not TOKEN.fullmatch(token) or len(set(token)) < 16):
            raise ValueError("Configure a service token generated from at least 32 random bytes.")
        timeout = float(os.getenv("AI_CATALOG_TIMEOUT_SECONDS", "3"))
        ttl = float(os.getenv("AI_CATALOG_TTL_SECONDS", "20"))
        in_flight = int(os.getenv("AI_MAX_IN_FLIGHT", "4"))
        if not (math.isfinite(timeout) and 0.1 <= timeout <= 10 and math.isfinite(ttl)
                and 1 <= ttl <= 300 and 1 <= in_flight <= 16):
            raise ValueError("Invalid AI timeout, refresh interval or concurrency limit.")
        return cls(token, backend_origin(os.getenv("AI_BACKEND_URL", cls.backend)), timeout, ttl, in_flight)
